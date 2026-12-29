// Stable analytics codes for the editor's refusal notes (`edit_refused`'s `reason`, analytics/events.md).
// The note text is shown to the person and never sent; only the code leaves. A note that is not a
// refusal (a hint, a preview line) has no code and sends nothing. Codes are history: never rename one.
import { NOTHING_TO_CLEAR_NOTE } from './bulldoze';
import {
  BRIDGE_SQUARE_NOTE, CAR_PARK_NOTE, CROSSING_ROAD_NOTE, CURVE_JUNCTION_NOTE, RAIL_JUNCTION_NOTE, STREET_JUNCTION_NOTE, HILL_NOTE, NO_PIECE_NOTE, NOTHING_TO_LIFT_NOTE, OFF_BOARD_NOTE,
  PLATFORM_NOTE, RAIL_CROSS_NOTE, RAIL_ON_ROAD_NOTE, RAIL_SPLIT_NOTE, RAISED_NOTE, RAISED_ROAD_NOTE, RAISED_ROAD_PIECE_NOTE,
  ONE_WAY_NOTES, ROAD_FOUR_NOTE, ROAD_ON_RAIL_NOTE, ROOM_MADE_NOTE, SCENERY_NOTE, STREET_CROSS_NOTE, TRACK_ON_RAISED_ROAD_NOTE, TWO_CURVES_NOTE,
} from './paint';
import {
  BOTTOM_NOTE, ENDS_APART_NOTE, FORECOURT_FLAT_NOTE, NO_ROAD_NOTE, NO_TRACK_NOTE, NOT_STRAIGHT_NOTE, NOT_STRAIGHT_ROAD_NOTE,
  PLATFORM_FLAT_NOTE, ROAD_UNDER_BRIDGE_NOTE, TOP_NOTE, TUNNEL_FLAT_NOTE, UNDER_BRIDGE_NOTE,
} from './slope';
import {
  BLANK_NAME_NOTE, BRIDGE_STATION_NOTE, NO_ROOM_NOTE, PLATFORM_BROKEN_NOTE, PLATFORM_LONGEST_NOTE, PLATFORM_SHORTEST_NOTE, SLOPED_STATION_NOTE,
} from './station';

const CODES = new Map<string, string>([
  [NOTHING_TO_CLEAR_NOTE, 'nothing_to_clear'],
  [PLATFORM_NOTE, 'platform_in_way'],
  [TWO_CURVES_NOTE, 'two_curves'],
  [SCENERY_NOTE, 'scenery_in_way'],
  [HILL_NOTE, 'hill_in_way'],
  [OFF_BOARD_NOTE, 'off_board'],
  [RAIL_CROSS_NOTE, 'rail_cross_angle'],
  [BRIDGE_SQUARE_NOTE, 'bridge_square'],
  [CROSSING_ROAD_NOTE, 'crossing_second_track'],
  [RAIL_SPLIT_NOTE, 'rail_split'],
  [ROAD_FOUR_NOTE, 'road_four_way'],
  [CAR_PARK_NOTE, 'car_park'],
  [RAIL_ON_ROAD_NOTE, 'rail_on_road_angle'],
  [ROAD_ON_RAIL_NOTE, 'road_on_rail_angle'],
  [NO_PIECE_NOTE, 'no_piece_fits'],
  [NOTHING_TO_LIFT_NOTE, 'nothing_to_lift'],
  [RAISED_NOTE, 'track_raised'],
  [RAISED_ROAD_NOTE, 'road_over_raised_track'],
  [RAISED_ROAD_PIECE_NOTE, 'road_raised'],
  [TRACK_ON_RAISED_ROAD_NOTE, 'track_under_road_bridge'],
  [STREET_CROSS_NOTE, 'street_cross'],
  [CURVE_JUNCTION_NOTE, 'junction_on_curve'],
  [RAIL_JUNCTION_NOTE, 'junction_on_rail'],
  [STREET_JUNCTION_NOTE, 'junction_on_street'],
  [NO_TRACK_NOTE, 'no_track'],
  [NOT_STRAIGHT_NOTE, 'not_straight'],
  [PLATFORM_FLAT_NOTE, 'platform_flat'],
  [UNDER_BRIDGE_NOTE, 'under_bridge_flat'],
  [TUNNEL_FLAT_NOTE, 'tunnel_flat'],
  [ENDS_APART_NOTE, 'ends_apart'],
  [TOP_NOTE, 'slope_top'],
  [BOTTOM_NOTE, 'slope_bottom'],
  [NO_ROAD_NOTE, 'no_road'],
  [NOT_STRAIGHT_ROAD_NOTE, 'road_not_straight'],
  [FORECOURT_FLAT_NOTE, 'forecourt_flat'],
  [ROAD_UNDER_BRIDGE_NOTE, 'road_under_bridge_flat'],
  [BRIDGE_STATION_NOTE, 'station_on_bridge'],
  [SLOPED_STATION_NOTE, 'station_sloped'],
  [BLANK_NAME_NOTE, 'blank_name'],
  [PLATFORM_LONGEST_NOTE, 'platform_longest'],
  [PLATFORM_SHORTEST_NOTE, 'platform_shortest'],
  [PLATFORM_BROKEN_NOTE, 'platform_broken'],
  [NO_ROOM_NOTE, 'station_no_room'],
  [ONE_WAY_NOTES.platform, 'one_way_platform'],
  [ONE_WAY_NOTES.building, 'one_way_building'],
  [ONE_WAY_NOTES.road, 'one_way_road'],
  [ONE_WAY_NOTES.track, 'one_way_track'],
  [ONE_WAY_NOTES.raised, 'one_way_raised'],
  [ONE_WAY_NOTES.hill, 'one_way_hill'],
  [ONE_WAY_NOTES.edge, 'one_way_edge'],
  [ROOM_MADE_NOTE, 'platform_made_room'],
]);

/** Every refusal note that has a code. */
export const CODED_NOTES: readonly string[] = [...CODES.keys()];

/** The refusal's stable code, or `null` when the note is not a known refusal (a hint, a preview line, no note). */
export function refusalCode(note: string | null | undefined): string | null {
  return note ? (CODES.get(note) ?? null) : null;
}
