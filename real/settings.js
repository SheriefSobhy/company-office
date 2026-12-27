// Look and behaviour numbers for the web page. Scene numbers are in data/scene.json.
export default {
  dataUrl: '../data/office.json', pollSeconds: 20,
  maxPixelRatio: 2, maxZoom: 1.35,
  // whole office view
  zoomEase: 6, wheelZoom: 0.0016, snapWhole: 0.22,      // snapWhole: a pinch ending this near the whole view finishes it
  smallBelow: 0.55, farUpdateHz: 12, farShadowEvery: 3, // under this zoom: small tags, fewer updates
  surroundBrightness: 0.55, tapReach: 24,
  farGap: 8, sideCard: 300, sideCardSmall: 160,         // screen pixels
  openCardSmall: 280,             // phone sideways: width of the opened card (it lies over the picture)
  farCardOpenAt: 0.85,            // phone upright: the list opens by itself this near the whole view (1 = whole view)
  cssPerMaster: 0.5,              // phone: one CSS pixel = two picture pixels
  day:   { exposure: 1.45, env: 1.15, sun: 1.5, sunColor: 0xffe6c4, shadow: 0.34 },
  night: { exposure: 1.25, env: 1.25, sun: 0.35, sunColor: 0xffc690, shadow: 0.22 },
  lightMapStrength: 0.75, lightMin: 0.55, lightMax: 1.75,
  clothRoughness: 0.88, clothSpecular: 0.5, skinRoughness: 0.58, skinSpecular: 0.45,
  albedo: 0.9,
  // places used by people, in picture pixels: not nearer the edges than this (lowestHead keeps them above the phone card)
  safeEdge: { side: 90, top: 110, lowestHead: 1350 },
  sofaDrop: 0.07,                   // metres: sink a little into soft seats
  staleHours: 6,                    // older data gets an amber dot and its date
  shadowMapSize: 1536,
  contactFoot: [0.15, 0.55], contactBody: [0.42, 0.3],     // radius, strength
  occlusionBias: 0.05, occlusionSoft: 1.3,                 // metres, picture pixels
  fade: 0.35, turnRate: 4.5, speedScale: 1.0,
  walkerRadius: 0.24, personSpace: 0.95, bodyGap: 0.66, sideStepSpeed: 0.6, giveWay: 4, startSpread: 3.5,   // seconds: not everybody gets up at once
  idleUpdateHz: 20,
  tagLift: 0.3,
  handZ: 0.778, handForward: 0.39, handSide: 0.12, typingLean: 9,   // lean in degrees
};
