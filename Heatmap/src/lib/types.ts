/**
 * Core domain model for WiFi Heatmap Planner.
 *
 * Coordinate convention
 * ----------------------
 * All floor-plan geometry (walls, rooms, APs, clients, devices, cables) is
 * stored in the *floor-plan image pixel space* of the floor it belongs to.
 * A floor's `metersPerPixel` converts pixel distance into real-world metres
 * and is derived from the scale wizard (two points + known distance).
 *
 * The canvas applies a single transform to a floor: pan (x,y) + zoom
 * (scale) on the stage, and the floor's own `rotation` inside the floor
 * group, so every object rotates with its floor plan.
 */

export type Band = '2.4' | '5' | '6'

export interface Point {
  x: number
  y: number
}

export type WallKind = 'wall' | 'door' | 'window' | 'partition' | 'open'

export type ToolId =
  | 'select'
  | 'pan'
  | 'floor'
  | 'wall'
  | 'door'
  | 'window'
  | 'room'
  | 'ap'
  | 'client'
  | 'cable'
  | 'device'
  | 'measure'
  | 'ruler'

export type ViewMode = 'floorplan' | 'topology' | 'analysis'

export type HeatmapType =
  | 'rssi'
  | 'snr'
  | 'coverage'
  | 'channel'
  | 'interference'
  | 'capacity'
  | 'datarate'

export type Quality = 'low' | 'medium' | 'high'

export type ApFilter = 'all' | string

export type DeviceKind =
  | 'router'
  | 'firewall'
  | 'core-switch'
  | 'access-switch'
  | 'poe-switch'
  | 'fiber-switch'
  | 'server'
  | 'cctv'
  | 'ip-phone'
  | 'iot'
  | 'other'

export type ClientKind =
  | 'laptop'
  | 'smartphone'
  | 'tablet'
  | 'iot'
  | 'cctv'
  | 'ip-phone'
  | 'pos'
  | 'industrial'

export type CableType = 'cat5e' | 'cat6' | 'cat6a' | 'om3' | 'om4' | 'smf'

export type ChannelWidth = 20 | 40 | 80 | 160 | 320

/** One radio (band) of an access point. */
export interface Radio {
  id: string
  band: Band
  enabled: boolean
  channel: number
  channelWidth: ChannelWidth
  /** Conducted transmit power in dBm. */
  txPowerDb: number
  antennaGainDbi: number
  /** Max spatial streams the profile exposes for this band. */
  spatialStreams: number
  /** Regulatory EIRP ceiling enforced for this band segment (dBm). */
  maxEirpDb: number
}

/** Wi-Fi access point placed on a floor. */
export interface Ap {
  id: string
  name: string
  profileId: string
  floorId: string
  x: number
  y: number
  rotation: number
  /** Mounting height above floor in metres. */
  heightM: number
  enabled: boolean
  radios: Radio[]
  notes?: string
}

export interface Wall {
  id: string
  floorId: string
  kind: WallKind
  name: string
  start: Point
  end: Point
  /** Material catalog id (see engine/walls/materials.ts). */
  material: string
  thicknessCm: number
  heightCm: number
  /** Per-band attenuation in dB (editable by the user). */
  att24: number
  att5: number
  att6: number
}

export interface Room {
  id: string
  floorId: string
  name: string
  /** Closed polygon in floor-plan pixel space. */
  vertices: Point[]
  requiredRssi: number
  requiredSnr: number
  /** Client density: average clients per m². */
  clientDensity: number
  application: string
  color?: string
}

export interface Client {
  id: string
  name: string
  floorId: string
  x: number
  y: number
  kind: ClientKind
  roomId?: string
  requiredRssi: number
  requiredSnr: number
  expectedThroughputMbps: number
  priority: number
}

export interface NetworkDevice {
  id: string
  name: string
  kind: DeviceKind
  floorId: string
  x: number
  y: number
  model?: string
  /** Uplink switch port used by this device (for AP→PoE switch links). */
  switchPort?: number
  poeStandard?: '802.3af' | '802.3at' | '802.3bt' | 'none'
  ports?: number
  notes?: string
}

export interface Cable {
  id: string
  name: string
  floorId: string
  type: CableType
  fromId: string
  toId: string
  /** Polyline route in floor-plan pixel space. */
  points: Point[]
  lengthM: number
  fromPort?: string
  toPort?: string
}

export interface Floor {
  id: string
  name: string
  /** Floor-plan image as data URL (PNG/JPG). */
  image?: string
  imageWidth: number
  imageHeight: number
  /** Real-world scale: metres per floor-plan pixel. */
  metersPerPixel: number
  rotation: number
  visible: boolean
  locked: boolean
  /** User-supplied reference line used by the scale wizard. */
  scaleRef?: { p1: Point; p2: Point; knownMeters: number }
}

export interface DesignRequirements {
  minRssi: number
  minSnr: number
  coverageTarget: number
  maxChannelUtilization: number
  maxCoChannelInterference: number
  targetClientDensity: number
  targetThroughputMbps: number
  targetApplication: string
  minOverlap: number
  maxOverlap: number
  rssiExcellent: number
  rssiGood: number
  rssiAcceptable: number
  rssiWeak: number
  snrExcellent: number
  snrGood: number
  snrAcceptable: number
  /**
   * RSSI-only classification for vendor coverage standards (true); false
   * keeps the strict RSSI+SNR (MCS-anchored) rule used by the IEEE baseline.
   */
  rssiOnly?: boolean
}

export interface BandSegment {
  /** Segment label, e.g. '5150-5250 MHz'. */
  label: string
  start: number
  end: number
  maxEirpDb: number
  indoorOnly: boolean
  maxWidth: number
  dfs: boolean
}

export interface RegulatoryProfile {
  code: string
  name: string
  source: string
  url?: string
  bandSegments: Partial<Record<Band, BandSegment[]>>
  notes: string[]
}

export interface ProjectSettings {
  /** Additional clutter / furniture loss (dB) applied everywhere. */
  clutterLossDb: number
  /** Client receiver antenna gain (dBi). */
  clientRxGainDbi: number
  /** Path loss model id: 'fspl' | 'itu'. */
  model: 'fspl' | 'itu'
  /** Throughput efficiency factor applied to PHY rate estimates. */
  throughputEfficiency: number
  /** Coverage standard id (see engine/rf/sensitivity.ts), or 'auto' to follow the AP brand. */
  coverageStandard: string
}

export interface Project {
  id: string
  name: string
  createdAt: number
  updatedAt: number
  floors: Floor[]
  aps: Ap[]
  walls: Wall[]
  rooms: Room[]
  clients: Client[]
  devices: NetworkDevice[]
  cables: Cable[]
  requirements: DesignRequirements
  regulatoryCode: string
  settings: ProjectSettings
}

/** Indexed row stored in the project library. */
export interface ProjectMeta {
  id: string
  name: string
  updatedAt: number
  apCount: number
  floorCount: number
}
