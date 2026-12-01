import ExpoModulesCore
import UIKit

final class TabBarSwipeBackView: ExpoView {
  private let watcher = TabBarSwipeBackController()

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    isUserInteractionEnabled = false
    isAccessibilityElement = false
    accessibilityElementsHidden = true
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window == nil { return }
    attach()
  }

  override func willMove(toSuperview newSuperview: UIView?) {
    super.willMove(toSuperview: newSuperview)
    if newSuperview == nil { detach() }
  }

  private func attach() {
    var responder: UIResponder? = next
    while let current = responder, !(current is UIViewController) { responder = current.next }
    guard let owner = responder as? UIViewController, owner !== watcher.parent else { return }
    detach()
    owner.addChild(watcher)
    watcher.view.frame = .zero
    addSubview(watcher.view)
    watcher.didMove(toParent: owner)
  }

  private func detach() {
    guard watcher.parent != nil else { return }
    watcher.willMove(toParent: nil)
    watcher.view.removeFromSuperview()
    watcher.removeFromParent()
  }
}

final class TabBarSwipeBackController: UIViewController {
  override func viewWillDisappear(_ animated: Bool) {
    super.viewWillDisappear(animated)
    guard #available(iOS 18.0, *), let page = page(), page.isMovingFromParent,
      let tabs = tabBarController, tabs.isTabBarHidden, let coordinator = transitionCoordinator,
      revealsBar(coordinator.viewController(forKey: .to))
    else { return }
    coordinator.animate(
      alongsideTransition: { _ in tabs.setTabBarHidden(false, animated: false) },
      completion: { context in
        if context.isCancelled { tabs.setTabBarHidden(true, animated: false) }
      })
  }

  private func page() -> UIViewController? {
    var current: UIViewController? = parent
    while let next = current, !(next.parent is UINavigationController) { current = next.parent }
    return current
  }

  private func revealsBar(_ target: UIViewController?) -> Bool {
    guard let target else { return true }
    var queue = [target]
    while !queue.isEmpty {
      let next = queue.removeFirst()
      if next is TabBarSwipeBackController { return false }
      queue.append(contentsOf: next.children)
    }
    return true
  }
}
