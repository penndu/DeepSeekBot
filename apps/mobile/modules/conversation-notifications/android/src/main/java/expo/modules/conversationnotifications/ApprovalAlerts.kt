package expo.modules.conversationnotifications

import android.app.NotificationManager
import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import expo.modules.notifications.notifications.model.Notification
import expo.modules.notifications.notifications.model.NotificationBehaviorRecord
import expo.modules.notifications.notifications.model.NotificationContent
import expo.modules.notifications.notifications.model.NotificationRequest
import expo.modules.notifications.notifications.triggers.ChannelAwareTrigger
import expo.modules.notifications.service.delegates.ExpoHandlingDelegate
import kotlinx.coroutines.delay
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.json.JSONObject
import org.json.JSONArray
import java.security.MessageDigest

internal interface ApprovalNotificationPlatform {
  val backgroundRunning: Boolean
  val foreground: Boolean
  fun permitted(): Boolean
  suspend fun build(notification: Notification, behavior: NotificationBehaviorRecord?): android.app.Notification
  fun post(identifier: String, notification: android.app.Notification)
  fun cancel(identifier: String)
}

private class AndroidApprovalNotifications(private val context: Context) : ApprovalNotificationPlatform {
  override val backgroundRunning get() = ConnectionService.running
  override val foreground get() = ExpoHandlingDelegate(context).isAppInForeground()
  override fun permitted(): Boolean = NotificationManagerCompat.from(context).areNotificationsEnabled() &&
    context.getSystemService(NotificationManager::class.java).getNotificationChannel("requests")?.importance != NotificationManager.IMPORTANCE_NONE
  override suspend fun build(notification: Notification, behavior: NotificationBehaviorRecord?) =
    ConversationPresentationDelegate(context).createApprovalNotification(notification, behavior)
  override fun post(identifier: String, notification: android.app.Notification) {
    NotificationManagerCompat.from(context).notify(identifier, 0, notification)
  }
  override fun cancel(identifier: String) { NotificationManagerCompat.from(context).cancel(identifier, 0) }
}

class ApprovalAlerts internal constructor(
  private val context: Context,
  private val platform: ApprovalNotificationPlatform = AndroidApprovalNotifications(context)
) : SQLiteOpenHelper(
  context, "approval-alerts.db", null, 2
) {
  private val mutex = Mutex()
  private val preferences = context.getSharedPreferences("approval-alert-policy", Context.MODE_PRIVATE)

  override fun onCreate(db: SQLiteDatabase) {
    db.execSQL("CREATE TABLE alerts (host TEXT NOT NULL, item TEXT NOT NULL, state TEXT NOT NULL, identifier TEXT, observed INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(host, item))")
    AlertRecovery.install(db)
  }
  override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
    if (oldVersion < 2) AlertRecovery.install(db)
  }

  suspend fun hosts(ids: Set<String>, approvalsEnabled: Boolean, policies: Map<String, Boolean> = emptyMap(), kinds: Map<String, Boolean> = emptyMap()) = mutex.withLock {
    val previous = preferences.getStringSet("hosts", emptySet()) ?: emptySet()
    for (host in previous - ids) forgetLocked(host)
    val muted = (preferences.getStringSet("muted", emptySet()) ?: emptySet()).intersect(ids).toMutableSet()
    for ((host, enabled) in policies) if (host in ids) {
      if (enabled) muted.remove(host) else muted.add(host)
    }
    check(preferences.edit().putStringSet("hosts", ids).putBoolean("enabled", approvalsEnabled).putStringSet("muted", muted).apply {
      if (kinds.isNotEmpty()) putString("kinds", JSONObject(kinds).toString())
    }.commit())
  }

  suspend fun forget(host: String) = mutex.withLock {
    val hosts = preferences.getStringSet("hosts", emptySet()) ?: emptySet()
    check(preferences.edit().putStringSet("hosts", hosts - host).commit())
    forgetLocked(host)
  }

  suspend fun verifiedAbsent(host: String, item: String): Unit = mutex.withLock {
    if (!paired(host)) return@withLock
    readableDatabase.rawQuery("SELECT identifier FROM alerts WHERE host = ? AND item = ?", arrayOf(host, item)).use {
      if (it.moveToFirst()) it.getString(0)?.let(platform::cancel)
    }
    writableDatabase.insertWithOnConflict("alerts", null, ContentValues().apply {
      put("host", host); put("item", item); put("state", "resolved"); put("observed", 1)
    }, SQLiteDatabase.CONFLICT_REPLACE)
    Unit
  }

  private fun forgetLocked(host: String) {
    readableDatabase.rawQuery("SELECT identifier FROM alerts WHERE host = ?", arrayOf(host)).use { rows ->
      while (rows.moveToNext()) rows.getString(0)?.let(platform::cancel)
    }
    for (group in RecoveryGroups(readableDatabase).read(host)) platform.cancel(identifier(host, group.id))
    RecoveryGroups(writableDatabase).forget(host)
    AlertRecovery(writableDatabase).forget(host)
    writableDatabase.delete("alerts", "host = ?", arrayOf(host))
  }

  suspend fun reconcile(snapshot: JSONObject): String {
    val banners = JSONArray()
    val host = snapshot.getString("hostId")
    val recovery = snapshot.optJSONObject("recovery")
    if (recovery != null && (!recovery.has("enabled") || !recovery.optBoolean("ready"))) {
      mutex.withLock {
        if (paired(host) && recovery.has("enabled")) AlertRecovery(writableDatabase).enter(
          host, recovery.getString("session"), false, recovery.getBoolean("enabled"), recoveryEpoch()
        )
      }
      return banners.toString()
    }
    val pending = snapshot.getJSONArray("pending").let { values ->
      (0 until values.length()).map { values.getString(it) }.toSet()
    }
    mutex.withLock {
      if (!paired(host)) return banners.toString()
      snapshot.optJSONObject("preferences")?.let {
        check(preferences.edit().putString("kinds", it.toString()).commit())
      }
      snapshot.optJSONArray("quietChannelIds")?.let {
        check(preferences.edit().putString("quiet:$host", it.toString()).commit())
      }
      val db = writableDatabase
      db.beginTransaction()
      try {
        val mode = recovery?.let { AlertRecovery(db).enter(host, it.getString("session"), true, it.getBoolean("enabled"), recoveryEpoch()) }
        db.rawQuery("SELECT item, identifier FROM alerts WHERE host = ? AND observed = 1 AND state != 'resolved'", arrayOf(host)).use { rows ->
          while (rows.moveToNext()) {
            val item = rows.getString(0)
            if (item !in pending) {
              rows.getString(1)?.let(platform::cancel)
              db.execSQL("UPDATE alerts SET state = 'resolved' WHERE host = ? AND item = ?", arrayOf(host, item))
            }
          }
        }
        for (item in pending) {
          db.insertWithOnConflict("alerts", null, ContentValues().apply {
            put("host", host); put("item", item); put("state", "pending"); put("observed", 1)
          }, SQLiteDatabase.CONFLICT_IGNORE)
          db.execSQL("UPDATE alerts SET observed = 1 WHERE host = ? AND item = ?", arrayOf(host, item))
        }
        snapshot.optJSONArray("silent")?.let { values ->
          for (index in 0 until values.length()) db.execSQL(
            "UPDATE alerts SET state = 'posted' WHERE host = ? AND item = ? AND state = 'pending'",
            arrayOf(host, values.getString(index))
          )
        }
        if (recovery != null && (mode == RecoveryMode.INITIAL || mode == RecoveryMode.RECOVERY)) {
          if (mode == RecoveryMode.INITIAL) snapshot.optJSONArray("items")?.let { facts ->
            for (index in 0 until facts.length()) {
              val fact = facts.getJSONObject(index)
              if (fact.optString("kind") in setOf("channel-reply", "channel-mention")) db.execSQL(
                "UPDATE alerts SET state = 'posted' WHERE host = ? AND item = ? AND state = 'pending'",
                arrayOf(host, fact.getString("itemId"))
              )
            }
          }
          val candidates = snapshot.getJSONArray("alerts").let { values ->
            (0 until values.length()).map { values.getJSONObject(it).getJSONObject("data") }
              .filter { policyAllows(it) && pendingState(host, it.getString("itemId")) }
          }
          RecoveryGroups(db).stage(host, recovery, candidates)
        }
      db.setTransactionSuccessful()
      } finally { db.endTransaction() }
    }
    presentGroups(host, snapshot.optBoolean("foreground"), banners)
    val alerts = snapshot.getJSONArray("alerts")
    for (index in 0 until alerts.length()) {
      val alert = alerts.getJSONObject(index)
      val data = alert.getJSONObject("data")
      if (snapshot.optBoolean("foreground") && platform.foreground) {
        mutex.withLock {
          val item = data.getString("itemId")
          if (policyAllows(data) && eligible(host, item, local = false, foreground = true)) {
            writableDatabase.execSQL("UPDATE alerts SET state = 'posted' WHERE host = ? AND item = ?", arrayOf(host, item))
            banners.put(alert)
          }
        }
        continue
      }
      if (!platform.backgroundRunning || platform.foreground) continue
      val content = NotificationContent.Builder()
        .setTitle(alert.getString("title"))
        .setText(alert.getString("body"))
        .setBody(data)
        .setCategoryId("tool-approval-once".takeIf { data.optString("kind") == "tool-approval" && alert.optString("categoryId") == it })
        .setAutoDismiss(true)
        .apply { useDefaultSound(); useDefaultVibrationPattern() }
        .build()
      val notification = Notification(NotificationRequest(
        identifier(host, data.getString("itemId")), content, ChannelAwareTrigger("requests")
      ))
      present(notification, null, local = true)
    }
    return banners.toString()
  }

  suspend fun present(notification: Notification, behavior: NotificationBehaviorRecord?, local: Boolean) {
    val request = notification.notificationRequest
    val data = request.content.body ?: return
    val host = data.optString("hostId")
    val item = data.optString("itemId")
    if (!local) runCatching { incoming?.invoke(host, item) }
    if (!local && platform.backgroundRunning) delay(1500)
    if (!mutex.withLock { policyAllows(data) && eligible(host, item, local) }) return
    val built = platform.build(notification, behavior)
    mutex.withLock {
      if (!policyAllows(data) || !eligible(host, item, local)) return
      val state = readableDatabase.rawQuery(
        "SELECT state FROM alerts WHERE host = ? AND item = ?", arrayOf(host, item)
      ).use { if (it.moveToFirst()) it.getString(0) else null }
      if (state == "posted" || state == "resolved") return
      if (!platform.permitted()) return
      val values = ContentValues().apply {
        put("host", host); put("item", item); put("state", "posted"); put("identifier", request.identifier)
      }
      if (state == null) writableDatabase.insertOrThrow("alerts", null, values)
      else writableDatabase.update("alerts", values, "host = ? AND item = ?", arrayOf(host, item))
      try {
        platform.post(request.identifier, built)
      } catch (error: Exception) {
        writableDatabase.execSQL("UPDATE alerts SET state = 'pending' WHERE host = ? AND item = ?", arrayOf(host, item))
        throw error
      }
    }
  }

  private fun recoveryEpoch() = context.getSharedPreferences("connection-mode", Context.MODE_PRIVATE).getLong("recoveryEpoch", 0)

  private fun pendingState(host: String, item: String): Boolean = readableDatabase.rawQuery(
    "SELECT state FROM alerts WHERE host = ? AND item = ?", arrayOf(host, item)
  ).use { it.moveToFirst() && it.getString(0) == "pending" }

  private fun groupAllowed(host: String) = paired(host) && preferences.getBoolean("enabled", true) &&
    host !in (preferences.getStringSet("muted", emptySet()) ?: emptySet())

  private fun groups(host: String) = RecoveryGroups(readableDatabase).read(host).map { group ->
    group.copy(members = group.members.filter(::policyAllows))
  }

  private suspend fun presentGroups(host: String, foreground: Boolean, banners: JSONArray) {
    val pending = mutex.withLock { groups(host) }
    for (group in pending) {
      val id = identifier(host, group.id)
      if (group.members.isEmpty() || !mutex.withLock { groupAllowed(host) }) {
        platform.cancel(id)
        continue
      }
      if (group.presented == group.signature) continue
      val alert = group.alert()
      if (foreground && platform.foreground) {
        if (group.surface == "system") continue
        mutex.withLock {
          val current = groups(host).find { it.batch == group.batch }
          if (groupAllowed(host) && platform.foreground && current != null && current.surface != "system" && current.signature == group.signature && current.presented != current.signature) {
            RecoveryGroups(writableDatabase).presented(current, "foreground")
            banners.put(alert)
          }
        }
        continue
      }
      if (group.surface == "foreground" || platform.foreground || !platform.backgroundRunning || !platform.permitted()) continue
      val content = NotificationContent.Builder().setTitle(alert.getString("title"))
        .setText(alert.getString("body")).setBody(alert.getJSONObject("data"))
        .setAutoDismiss(true).apply { useDefaultSound(); useDefaultVibrationPattern() }.build()
      val built = platform.build(Notification(NotificationRequest(id, content, ChannelAwareTrigger("requests"))), null)
      mutex.withLock {
        val current = groups(host).find { it.batch == group.batch }
        if (!groupAllowed(host) || platform.foreground || !platform.backgroundRunning || !platform.permitted() ||
          current == null || current.surface == "foreground" || current.signature != group.signature || current.presented == current.signature) return@withLock
        val audible = current.presented == null && AlertRecovery(writableDatabase).claimSound(current.batch)
        val notification = if (audible) built else NotificationCompat.Builder(context, built).setSilent(true).build()
        platform.post(id, notification)
        RecoveryGroups(writableDatabase).presented(current, "system")
      }
    }
  }

  private fun eligible(host: String, item: String, local: Boolean, foreground: Boolean = false): Boolean {
    if (!paired(host) || !preferences.getBoolean("enabled", true)) return false
    if (host in (preferences.getStringSet("muted", emptySet()) ?: emptySet())) return false
    if (platform.foreground != foreground) return false
    if (local && (!platform.backgroundRunning || platform.foreground)) return false
    val state = readableDatabase.rawQuery("SELECT state FROM alerts WHERE host = ? AND item = ?", arrayOf(host, item))
      .use { if (it.moveToFirst()) it.getString(0) else null }
    return state != "posted" && state != "resolved" && state != "grouped" && (foreground || platform.permitted())
  }

  private fun policyAllows(data: JSONObject): Boolean {
    val kind = when (data.optString("kind")) {
      "tool-approval", "workspace-grant-request", "auto-rejection", "group-join-request" -> "approval"
      "user-question", "assignment-waiting-human", "assignment-blocked" -> "question"
      "private-input" -> "private-input"
      "channel-reply", "channel-mention" -> "reply"
      "native-session-input" -> if (data.optString("input") == "question") "question" else "approval"
      else -> return false
    }
    val policy = preferences.getString("kinds", null)?.let(::JSONObject)
    if (policy?.optBoolean(kind, false) == false) return false
    if (kind != "reply") return true
    val quiet = JSONArray(preferences.getString("quiet:${data.optString("hostId")}", "[]"))
    return (0 until quiet.length()).none { quiet.getString(it) == data.optString("channelId") }
  }

  private fun paired(host: String): Boolean = !preferences.contains("hosts") ||
    host in (preferences.getStringSet("hosts", emptySet()) ?: emptySet())

  companion object {
    @Volatile var incoming: ((String, String) -> Unit)? = null
    @Volatile private var instance: ApprovalAlerts? = null
    fun get(context: Context): ApprovalAlerts = instance ?: synchronized(this) {
      instance ?: ApprovalAlerts(context.applicationContext).also { instance = it }
    }
    fun handles(notification: Notification): Boolean = notification.notificationRequest.content.body?.let {
      it.optInt("v") == 1 && it.optString("kind") in setOf("tool-approval", "workspace-grant-request", "auto-rejection", "group-join-request", "user-question", "assignment-waiting-human", "assignment-blocked", "private-input", "channel-reply", "channel-mention", "native-session-input") &&
        it.optString("hostId").isNotEmpty() && it.optString("itemId").isNotEmpty()
    } == true
    private fun identifier(host: String, item: String): String = "local-approval-" +
      MessageDigest.getInstance("SHA-256").digest("$host\u0000$item".toByteArray()).joinToString("") { "%02x".format(it) }
  }
}
