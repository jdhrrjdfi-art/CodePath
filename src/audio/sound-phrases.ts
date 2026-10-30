export interface SoundNote { at: number; duration: number; interval: number; gain: number; glide?: number }
export const soundPhrases = {
  tap: [{ at: 0, duration: .052, interval: 0, gain: 1 }],
  preview: [{ at: 0, duration: .052, interval: 0, gain: 1 }],
  toggle: [{ at: 0, duration: .065, interval: -5, gain: .7 }, { at: .055, duration: .09, interval: 0, gain: 1 }],
  selection: [{ at: 0, duration: .075, interval: 0, gain: .7 }, { at: .065, duration: .13, interval: 7, gain: 1 }],
  tab: [{ at: 0, duration: .095, interval: -5, gain: 1, glide: -.1 }],
  navigation: [{ at: 0, duration: .14, interval: -7, gain: .65 }, { at: .09, duration: .19, interval: 0, gain: 1 }],
  expand: [{ at: 0, duration: .22, interval: -2, gain: 1, glide: .25 }],
  run: [{ at: 0, duration: .065, interval: -12, gain: .65 }, { at: .055, duration: .14, interval: 0, gain: 1 }],
  check: [{ at: 0, duration: .15, interval: 0, gain: 1 }, { at: 0, duration: .13, interval: 7, gain: .45 }],
  exercise: [{ at: 0, duration: .13, interval: 0, gain: .65 }, { at: .08, duration: .15, interval: 4, gain: .8 }, { at: .17, duration: .22, interval: 7, gain: 1 }],
  lesson: [{ at: 0, duration: .2, interval: 0, gain: .65 }, { at: .12, duration: .21, interval: 4, gain: .75 }, { at: .26, duration: .24, interval: 7, gain: .85 }, { at: .42, duration: .36, interval: 12, gain: 1 }],
  skill: [{ at: 0, duration: .16, interval: 0, gain: .6 }, { at: .1, duration: .2, interval: 7, gain: .7 }, { at: .22, duration: .24, interval: 12, gain: .85 }, { at: .35, duration: .32, interval: 16, gain: 1 }],
  error: [{ at: 0, duration: .15, interval: -5, gain: 1 }, { at: .13, duration: .2, interval: -9, gain: .75 }],
} as const satisfies Record<string, readonly SoundNote[]>;
