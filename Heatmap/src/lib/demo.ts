/**
 * Demo project used to make the tool usable immediately without any import.
 * A single floor, a handful of rooms/walls/APs and sensible design targets.
 * All coordinates are in floor-plan image pixel space.
 */

import type { Project } from '@/lib/types'
import { uid } from '@/lib/ids'
import { ARUBA_AP25_PROFILE_ID, makeRadiosForProfile } from '@/engine/ap/profiles'
import { coverageTierThresholds } from '@/engine/rf/sensitivity'
import {
  DEFAULT_REGULATORY_CODE,
  DEFAULT_REQUIREMENTS,
  DEFAULT_SETTINGS,
} from '@/lib/defaults'

const COV = coverageTierThresholds()

const MAX_EIRP: Record<'2.4' | '5' | '6', number> = {
  '2.4': 20,
  '5': 23,
  '6': 23,
}

export function createDemoProject(): Project {
  const now = Date.now()
  const floorId = uid('floor')
  const wallIds = [uid('wall'), uid('wall'), uid('wall'), uid('wall'), uid('wall'), uid('wall'), uid('wall')]

  const roomServer = uid('room')
  const roomMeeting = uid('room')
  const roomOps = uid('room')

  const rooms = [
    {
      id: roomServer,
      floorId,
      name: 'Server Room',
      vertices: [
        { x: 80, y: 80 },
        { x: 320, y: 80 },
        { x: 320, y: 260 },
        { x: 80, y: 260 },
      ],
      requiredRssi: COV.minRssi,
      requiredSnr: COV.minSnr,
      clientDensity: 0.02,
      application: 'VoIP + Database',
    },
    {
      id: roomMeeting,
      floorId,
      name: 'Meeting Room',
      vertices: [
        { x: 380, y: 80 },
        { x: 680, y: 80 },
        { x: 680, y: 300 },
        { x: 380, y: 300 },
      ],
      requiredRssi: COV.minRssi,
      requiredSnr: COV.minSnr,
      clientDensity: 0.05,
      application: 'Video Conferencing',
    },
    {
      id: roomOps,
      floorId,
      name: 'Open Office',
      vertices: [
        { x: 120, y: 360 },
        { x: 680, y: 360 },
        { x: 680, y: 620 },
        { x: 120, y: 620 },
      ],
      requiredRssi: COV.rssiAcceptable,
      requiredSnr: COV.snrAcceptable,
      clientDensity: 0.08,
      application: 'General Work',
    },
  ]

  const walls = [
    { id: wallIds[0], floorId, kind: 'wall' as const, name: 'Server Wall 1', start: { x: 320, y: 80 }, end: { x: 320, y: 260 }, material: 'concrete', thicknessCm: 15, heightCm: 300, att24: 12, att5: 15, att6: 18 },
    { id: wallIds[1], floorId, kind: 'wall' as const, name: 'Meeting Wall', start: { x: 380, y: 80 }, end: { x: 380, y: 300 }, material: 'lightweight-brick', thicknessCm: 10, heightCm: 300, att24: 6, att5: 8, att6: 10 },
    { id: wallIds[2], floorId, kind: 'wall' as const, name: 'Office Wall L', start: { x: 80, y: 320 }, end: { x: 120, y: 320 }, material: 'concrete', thicknessCm: 15, heightCm: 300, att24: 12, att5: 15, att6: 18 },
    { id: wallIds[3], floorId, kind: 'wall' as const, name: 'Office Wall R', start: { x: 680, y: 300 }, end: { x: 680, y: 620 }, material: 'concrete', thicknessCm: 15, heightCm: 300, att24: 12, att5: 15, att6: 18 },
    { id: wallIds[4], floorId, kind: 'wall' as const, name: 'Office Wall B', start: { x: 120, y: 360 }, end: { x: 680, y: 360 }, material: 'lightweight-brick', thicknessCm: 10, heightCm: 300, att24: 6, att5: 8, att6: 10 },
    { id: wallIds[5], floorId, kind: 'wall' as const, name: 'Office Wall T', start: { x: 120, y: 620 }, end: { x: 680, y: 620 }, material: 'lightweight-brick', thicknessCm: 10, heightCm: 300, att24: 6, att5: 8, att6: 10 },
    { id: wallIds[6], floorId, kind: 'wall' as const, name: 'Server Wall 2', start: { x: 80, y: 80 }, end: { x: 320, y: 80 }, material: 'drywall', thicknessCm: 10, heightCm: 300, att24: 4, att5: 5, att6: 6 },
  ]

  const apA = uid('ap')
  const apB = uid('ap')
  const apC = uid('ap')

  const aps = [
    {
      id: apA,
      name: 'AP-A (Server)',
      profileId: ARUBA_AP25_PROFILE_ID,
      floorId,
      x: 200,
      y: 170,
      rotation: 0,
      heightM: 3,
      enabled: true,
      radios: makeRadiosForProfile(ARUBA_AP25_PROFILE_ID, MAX_EIRP),
    },
    {
      id: apB,
      name: 'AP-B (Meeting)',
      profileId: ARUBA_AP25_PROFILE_ID,
      floorId,
      x: 530,
      y: 190,
      rotation: 90,
      heightM: 3,
      enabled: true,
      radios: makeRadiosForProfile(ARUBA_AP25_PROFILE_ID, MAX_EIRP),
    },
    {
      id: apC,
      name: 'AP-C (Office)',
      profileId: ARUBA_AP25_PROFILE_ID,
      floorId,
      x: 400,
      y: 480,
      rotation: 0,
      heightM: 3,
      enabled: true,
      radios: makeRadiosForProfile(ARUBA_AP25_PROFILE_ID, MAX_EIRP),
    },
  ]

  const clients = [
    { id: uid('client'), name: 'Laptop-1', floorId, x: 250, y: 200, kind: 'laptop' as const, roomId: roomServer, requiredRssi: COV.minRssi, requiredSnr: COV.minSnr, expectedThroughputMbps: 200, priority: 2 },
    { id: uid('client'), name: 'Laptop-2', floorId, x: 500, y: 150, kind: 'laptop' as const, roomId: roomMeeting, requiredRssi: COV.minRssi, requiredSnr: COV.minSnr, expectedThroughputMbps: 150, priority: 1 },
    { id: uid('client'), name: 'Phone-1', floorId, x: 300, y: 500, kind: 'smartphone' as const, roomId: roomOps, requiredRssi: COV.rssiAcceptable, requiredSnr: COV.snrAcceptable, expectedThroughputMbps: 50, priority: 3 },
  ]

  return {
    id: uid('proj'),
    name: 'Lantai 2 — Kantor (Demo)',
    createdAt: now,
    updatedAt: now,
    floors: [
      {
        id: floorId,
        name: 'Floor 2',
        imageWidth: 800,
        imageHeight: 700,
        metersPerPixel: 0.02,
        rotation: 0,
        visible: true,
        locked: false,
      },
    ],
    aps,
    walls,
    rooms,
    clients,
    devices: [],
    cables: [],
    requirements: { ...DEFAULT_REQUIREMENTS },
    regulatoryCode: DEFAULT_REGULATORY_CODE,
    settings: { ...DEFAULT_SETTINGS },
  }
}
