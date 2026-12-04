import type { PersonaBotAsr, PersonaBotVoice } from '../bots/persona-bot.js';
import type { AsrPreset, TtsPreset } from './presets.js';
import type {
  AsrProviderView,
  TtsProviderView,
  VoiceDefaults,
  VoiceSpeechThreshold,
} from './providers.js';

export interface VoiceProvidersView {
  presets: readonly TtsPreset[];
  providers: TtsProviderView[];
  asrPresets: readonly AsrPreset[];
  asrProviders: AsrProviderView[];
  defaults: VoiceDefaults;
  speechThreshold: VoiceSpeechThreshold;
  bot?: { slug: string; selected: PersonaBotVoice | null; asr: PersonaBotAsr | null };
}

export interface VoiceTranscriptionView {
  providerId: string;
  language: string | null;
  text: string;
  latencyMs: number;
}

export interface VoiceSynthesisView {
  providerId: string;
  voiceId: string | null;
  mime: string;
  bytes: number;
  latencyMs: number;
  text: string;
  audio: string;
}
