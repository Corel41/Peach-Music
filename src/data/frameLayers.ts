// GENERATED from the Blender layer renders (blender/frames/flora_layers.py): do not edit by hand.
// A layered frame: the same picture as the still frame, cut into parts that can sway on their own — the vine (still),
// every leaf, every flower with its stalk — listed back to front. Numbers are pixels of the 640 px render:
// box = left, top, width, height of the part; pivot = the point it swings on (a leaf's foot, where a flower's stalk
// meets the vine). anim: the part's picture is itself a 3 s loop (30 frames) rendered in 3D, in which every petal
// of the flower moves on its own hinge as a breeze crosses it.
/* eslint-disable @typescript-eslint/no-require-imports */
export type FrameLayer = { src: number; kind: 'base' | 'leaf' | 'rose' | 'bud' | 'hero'; corner?: 'tr' | 'bl'; box: [number, number, number, number]; pivot: [number, number]; anim?: boolean };
export type LayeredFrame = { size: number; layers: FrameLayer[]; petals: number[] };
export const WHITE_ROSE_LAYERS: LayeredFrame = {
  size: 640,
  layers: [
    { src: require('../../assets/frames/white_rose/leaf13.webp'), kind: 'leaf', box: [499, 339, 48, 48], pivot: [502.6, 379.3] },
    { src: require('../../assets/frames/white_rose/leaf12.webp'), kind: 'leaf', box: [479, 380, 62, 53], pivot: [482.8, 421.7] },
    { src: require('../../assets/frames/white_rose/leaf11.webp'), kind: 'leaf', box: [452, 431, 75, 51], pivot: [455.8, 460.7] },
    { src: require('../../assets/frames/white_rose/leaf10.webp'), kind: 'leaf', box: [404, 475, 87, 49], pivot: [408.5, 486.4] },
    { src: require('../../assets/frames/white_rose/leaf9.webp'), kind: 'leaf', box: [351, 486, 88, 52], pivot: [356.2, 490.4] },
    { src: require('../../assets/frames/white_rose/leaf8.webp'), kind: 'leaf', box: [302, 510, 91, 61], pivot: [306.4, 515.1] },
    { src: require('../../assets/frames/white_rose/leaf7.webp'), kind: 'leaf', box: [218, 514, 79, 93], pivot: [231.8, 518.1] },
    { src: require('../../assets/frames/white_rose/leaf6.webp'), kind: 'leaf', box: [144, 488, 78, 100], pivot: [165.4, 491.7] },
    { src: require('../../assets/frames/white_rose/leaf5.webp'), kind: 'leaf', box: [28, 309, 90, 90], pivot: [113.7, 387.0] },
    { src: require('../../assets/frames/white_rose/leaf4.webp'), kind: 'leaf', box: [49, 235, 80, 90], pivot: [124.4, 320.0] },
    { src: require('../../assets/frames/white_rose/leaf3.webp'), kind: 'leaf', box: [111, 165, 53, 99], pivot: [152.9, 259.2] },
    { src: require('../../assets/frames/white_rose/leaf2.webp'), kind: 'leaf', box: [135, 137, 52, 78], pivot: [157.9, 210.6] },
    { src: require('../../assets/frames/white_rose/leaf1.webp'), kind: 'leaf', box: [174, 99, 46, 78], pivot: [196.6, 172.9] },
    { src: require('../../assets/frames/white_rose/leaf0.webp'), kind: 'leaf', box: [227, 99, 47, 52], pivot: [235.8, 147.4] },
    { src: require('../../assets/frames/white_rose/vine.webp'), kind: 'base', box: [114, 105, 428, 431], pivot: [320.0, 320.0] },
    { src: require('../../assets/frames/white_rose/rose6.webp'), kind: 'bud', box: [171, 81, 62, 102], pivot: [216.1, 164.9], anim: true },
    { src: require('../../assets/frames/white_rose/rose4.webp'), kind: 'bud', box: [158, 324, 65, 134], pivot: [179.1, 442.5], anim: true },
    { src: require('../../assets/frames/white_rose/rose5.webp'), kind: 'bud', box: [486, 333, 101, 75], pivot: [503.3, 355.3], anim: true },
    { src: require('../../assets/frames/white_rose/rose3.webp'), kind: 'rose', box: [361, 422, 115, 120], pivot: [390.6, 492.8], anim: true },
    { src: require('../../assets/frames/white_rose/rose1.webp'), kind: 'rose', box: [75, 209, 139, 173], pivot: [136.5, 285.8], anim: true },
    { src: require('../../assets/frames/white_rose/rose2.webp'), kind: 'rose', box: [206, 420, 172, 156], pivot: [281.8, 502.7], anim: true },
    { src: require('../../assets/frames/white_rose/rose0.webp'), kind: 'rose', box: [64, 313, 218, 235], pivot: [179.2, 442.6], anim: true },
  ],
  // loose petals that drift down inside the avatar: white and blush, three poses each
  petals: [require('../../assets/frames/white_rose/petal_white_0.webp'), require('../../assets/frames/white_rose/petal_white_1.webp'), require('../../assets/frames/white_rose/petal_white_2.webp'), require('../../assets/frames/white_rose/petal_blush_0.webp'), require('../../assets/frames/white_rose/petal_blush_1.webp'), require('../../assets/frames/white_rose/petal_blush_2.webp')],
};

// The frame round the profile card that goes with a layered avatar frame: two sprays, one hung on the card's top-right
// corner and one on its bottom-left (`corner`), so it fits a card of any height without stretching anything.
// Numbers are pixels of the 852 x 1080 render; `card` is the card's own box inside it (left, top, width, height).
// kind 'hero' = the biggest flower of a spray, the only one whose petals move (anim); the small ones only lean.
export type LayeredCard = { card: [number, number, number, number]; layers: FrameLayer[]; petals: number[] };
export const WHITE_ROSE_CARD: LayeredCard = {
  card: [52.5, 90.0, 747.0, 900.0],
  layers: [
    { src: require('../../assets/frames/white_rose_card/leaf33.webp'), kind: 'leaf', corner: 'bl', box: [71, 813, 75, 143], pivot: [96.0, 951.0] },
    { src: require('../../assets/frames/white_rose_card/leaf32.webp'), kind: 'leaf', corner: 'bl', box: [92, 855, 101, 102], pivot: [96.0, 951.0] },
    { src: require('../../assets/frames/white_rose_card/leaf31.webp'), kind: 'leaf', corner: 'tr', box: [701, 145, 91, 169], pivot: [718.5, 150.0] },
    { src: require('../../assets/frames/white_rose_card/leaf30.webp'), kind: 'leaf', corner: 'tr', box: [584, 52, 139, 112], pivot: [718.5, 150.0] },
    { src: require('../../assets/frames/white_rose_card/leaf29.webp'), kind: 'leaf', corner: 'tr', box: [654, 146, 97, 158], pivot: [718.5, 150.0] },
    { src: require('../../assets/frames/white_rose_card/leaf28.webp'), kind: 'leaf', corner: 'tr', box: [634, 144, 95, 171], pivot: [718.5, 150.0] },
    { src: require('../../assets/frames/white_rose_card/leaf27.webp'), kind: 'leaf', corner: 'tr', box: [560, 124, 163, 86], pivot: [718.5, 150.0] },
    { src: require('../../assets/frames/white_rose_card/leaf26.webp'), kind: 'leaf', corner: 'bl', box: [77, 898, 118, 88], pivot: [81.0, 960.0] },
    { src: require('../../assets/frames/white_rose_card/leaf25.webp'), kind: 'leaf', corner: 'bl', box: [66, 853, 95, 111], pivot: [81.0, 960.0] },
    { src: require('../../assets/frames/white_rose_card/leaf24.webp'), kind: 'leaf', corner: 'bl', box: [76, 886, 111, 79], pivot: [81.0, 960.0] },
    { src: require('../../assets/frames/white_rose_card/leaf23.webp'), kind: 'leaf', corner: 'bl', box: [77, 919, 121, 65], pivot: [81.0, 960.0] },
    { src: require('../../assets/frames/white_rose_card/leaf22.webp'), kind: 'leaf', corner: 'tr', box: [712, 123, 74, 135], pivot: [748.5, 127.5] },
    { src: require('../../assets/frames/white_rose_card/leaf21.webp'), kind: 'leaf', corner: 'tr', box: [652, 49, 101, 89], pivot: [748.5, 127.5] },
    { src: require('../../assets/frames/white_rose_card/leaf20.webp'), kind: 'leaf', corner: 'tr', box: [678, 124, 89, 106], pivot: [748.5, 127.5] },
    { src: require('../../assets/frames/white_rose_card/leaf19.webp'), kind: 'leaf', corner: 'tr', box: [631, 123, 123, 84], pivot: [748.5, 127.5] },
    { src: require('../../assets/frames/white_rose_card/leaf18.webp'), kind: 'leaf', corner: 'tr', box: [652, 117, 101, 101], pivot: [748.5, 127.5] },
    { src: require('../../assets/frames/white_rose_card/leaf17.webp'), kind: 'leaf', corner: 'bl', box: [227, 947, 67, 50], pivot: [231.5, 993.4] },
    { src: require('../../assets/frames/white_rose_card/leaf16.webp'), kind: 'leaf', corner: 'bl', box: [167, 982, 61, 45], pivot: [171.0, 992.1] },
    { src: require('../../assets/frames/white_rose_card/leaf15.webp'), kind: 'leaf', corner: 'bl', box: [105, 951, 81, 46], pivot: [108.9, 986.7] },
    { src: require('../../assets/frames/white_rose_card/leaf14.webp'), kind: 'leaf', corner: 'bl', box: [44, 948, 39, 72], pivot: [60.8, 952.8] },
    { src: require('../../assets/frames/white_rose_card/leaf13.webp'), kind: 'leaf', corner: 'bl', box: [46, 888, 58, 77], pivot: [50.5, 892.4] },
    { src: require('../../assets/frames/white_rose_card/leaf12.webp'), kind: 'leaf', corner: 'bl', box: [8, 828, 52, 67], pivot: [51.0, 831.7] },
    { src: require('../../assets/frames/white_rose_card/leaf11.webp'), kind: 'leaf', corner: 'bl', box: [46, 762, 64, 96], pivot: [50.9, 767.3] },
    { src: require('../../assets/frames/white_rose_card/leaf10.webp'), kind: 'leaf', corner: 'tr', box: [391, 80, 71, 41], pivot: [458.3, 85.4] },
    { src: require('../../assets/frames/white_rose_card/leaf9.webp'), kind: 'leaf', corner: 'tr', box: [470, 56, 58, 39], pivot: [524.6, 85.6] },
    { src: require('../../assets/frames/white_rose_card/leaf8.webp'), kind: 'leaf', corner: 'tr', box: [517, 82, 74, 44], pivot: [586.1, 86.1] },
    { src: require('../../assets/frames/white_rose_card/leaf7.webp'), kind: 'leaf', corner: 'tr', box: [598, 53, 57, 43], pivot: [651.6, 87.4] },
    { src: require('../../assets/frames/white_rose_card/leaf6.webp'), kind: 'leaf', corner: 'tr', box: [647, 82, 74, 43], pivot: [716.4, 89.5] },
    { src: require('../../assets/frames/white_rose_card/leaf5.webp'), kind: 'leaf', corner: 'tr', box: [745, 52, 37, 61], pivot: [777.6, 108.7] },
    { src: require('../../assets/frames/white_rose_card/leaf4.webp'), kind: 'leaf', corner: 'tr', box: [751, 83, 54, 84], pivot: [800.2, 162.9] },
    { src: require('../../assets/frames/white_rose_card/leaf3.webp'), kind: 'leaf', corner: 'tr', box: [792, 165, 49, 64], pivot: [801.2, 225.1] },
    { src: require('../../assets/frames/white_rose_card/leaf2.webp'), kind: 'leaf', corner: 'tr', box: [752, 211, 54, 85], pivot: [801.1, 291.3] },
    { src: require('../../assets/frames/white_rose_card/leaf1.webp'), kind: 'leaf', corner: 'tr', box: [788, 286, 47, 70], pivot: [801.0, 352.0] },
    { src: require('../../assets/frames/white_rose_card/leaf0.webp'), kind: 'leaf', corner: 'tr', box: [751, 319, 57, 103], pivot: [801.0, 416.7] },
    { src: require('../../assets/frames/white_rose_card/vine.webp'), kind: 'base', corner: 'bl', box: [27, 56, 802, 953], pivot: [426.0, 540.0] },
    { src: require('../../assets/frames/white_rose_card/rose10.webp'), kind: 'bud', corner: 'bl', box: [246, 988, 49, 40], pivot: [252.0, 994.5] },
    { src: require('../../assets/frames/white_rose_card/rose11.webp'), kind: 'bud', corner: 'bl', box: [26, 738, 34, 46], pivot: [51.0, 777.0] },
    { src: require('../../assets/frames/white_rose_card/rose5.webp'), kind: 'bud', corner: 'tr', box: [426, 44, 48, 48], pivot: [468.0, 85.5] },
    { src: require('../../assets/frames/white_rose_card/rose6.webp'), kind: 'bud', corner: 'tr', box: [791, 414, 39, 50], pivot: [801.0, 423.0] },
    { src: require('../../assets/frames/white_rose_card/rose3.webp'), kind: 'rose', corner: 'tr', box: [484, 55, 94, 72], pivot: [513.0, 85.5] },
    { src: require('../../assets/frames/white_rose_card/rose4.webp'), kind: 'rose', corner: 'tr', box: [747, 321, 86, 79], pivot: [801.0, 345.0] },
    { src: require('../../assets/frames/white_rose_card/rose9.webp'), kind: 'rose', corner: 'bl', box: [13, 814, 112, 82], pivot: [51.0, 867.0] },
    { src: require('../../assets/frames/white_rose_card/rose8.webp'), kind: 'rose', corner: 'bl', box: [127, 937, 85, 112], pivot: [193.5, 993.0] },
    { src: require('../../assets/frames/white_rose_card/rose1.webp'), kind: 'rose', corner: 'tr', box: [562, 47, 113, 135], pivot: [594.0, 87.0] },
    { src: require('../../assets/frames/white_rose_card/rose2.webp'), kind: 'rose', corner: 'tr', box: [703, 192, 138, 123], pivot: [801.0, 247.5] },
    { src: require('../../assets/frames/white_rose_card/rose7.webp'), kind: 'hero', corner: 'bl', box: [0, 864, 175, 193], pivot: [69.0, 975.0], anim: true },
    { src: require('../../assets/frames/white_rose_card/rose0.webp'), kind: 'hero', corner: 'tr', box: [604, 21, 245, 250], pivot: [771.0, 108.0], anim: true },
  ],
  petals: WHITE_ROSE_LAYERS.petals,
};
