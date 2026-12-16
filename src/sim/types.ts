export const GRID_W = 148;
export const GRID_H = 108;
export const TILE_SIZE = 32;

export const MIN_ZOOM = 0.28;
export const MAX_ZOOM = 14.0;
// Top zoom threshold for close-up NPC activity labels
export const ACTIVITY_ZOOM_THRESHOLD = 4.2;

export type ViewMode = 'perspective' | 'orthographic' | '2d';

export type TileType =
  | 'grass'
  | 'forest'
  | 'river'
  | 'bridge'
  | 'road'
  | 'plaza'
  | 'residential'
  | 'office'
  | 'cafe'
  | 'shop'
  | 'park'
  | 'fire_station'
  | 'police_station'
  | 'prison'
  | 'power_plant'
  | 'solar_park'
  | 'coal_plant'
  | 'nuclear_plant'
  | 'wind_turbine'
  | 'substation'
  | 'sewage_plant'
  | 'pump_station'
  | 'car_dealership'
  | 'cemetery'
  | 'bus_stop'
  | 'crop_field'
  | 'animal_farm'
  | 'recycling_center'
  | 'university'
  | 'stadium'
  | 'courthouse'
  | 'animal_shelter'
  | 'outdoor_pool'
  | 'factory'
  | 'landmark'
  | 'hospital'
  | 'doctor'
  | 'pharmacy'
  | 'rehab'
  | 'school'
  | 'kindergarten'
  | 'market'
  | 'hotel'
  | 'culture'
  | 'casino'
  | 'gym'
  | 'parking_garage'
  | 'subway_station'
  | 'airport'
  | 'farm';

export type BuildingTileType =
  | 'residential'
  | 'office'
  | 'cafe'
  | 'shop'
  | 'fire_station'
  | 'police_station'
  | 'prison'
  | 'power_plant'
  | 'solar_park'
  | 'coal_plant'
  | 'nuclear_plant'
  | 'substation'
  | 'sewage_plant'
  | 'pump_station'
  | 'car_dealership'
  | 'cemetery'
  | 'animal_farm'
  | 'recycling_center'
  | 'university'
  | 'stadium'
  | 'courthouse'
  | 'animal_shelter'
  | 'outdoor_pool'
  | 'factory'
  | 'landmark'
  | 'hospital'
  | 'doctor'
  | 'pharmacy'
  | 'rehab'
  | 'school'
  | 'kindergarten'
  | 'market'
  | 'hotel'
  | 'culture'
  | 'casino'
  | 'gym'
  | 'parking_garage'
  | 'subway_station'
  | 'airport'
  | 'farm';

export type DistrictId =
  | 'altstadt'
  | 'geschaeftsviertel'
  | 'wohnsiedlung_nord'
  | 'wohnsiedlung_sued'
  | 'werksviertel'
  | 'stadtpark'
  | 'isarauen'
  | 'stadtwald'
  | 'umland_west'
  | 'umland_ost'
  | 'flughafen_areal';

export type BuildingShape = 'rect' | 'l_shape' | 'u_shape' | 'courtyard' | 'merged';

export type RoofStyle =
  | 'gable_terracotta'
  | 'hip_terracotta'
  | 'mansard'
  | 'flat_office'
  | 'industrial_sawtooth'
  | 'civic_slate'
  | 'cathedral_spires'
  | 'glass_atrium'
  | 'opera_house'
  | 'hospital_cross'
  | 'solar_array'
  | 'nuclear_dome'
  | 'prison_yard'
  | 'casino_neon'
  | 'airport_terminal'
  | 'farm_barn'
  | 'car_showroom'
  | 'substation_yard'
  | 'sewage_basins'
  | 'cemetery_chapel'
  | 'stadium_bowl'
  | 'university_dome'
  | 'pool_deck';

export type BuildingTier = 'standard' | 'luxus' | 'verfallen';

export type WeatherType = 'sun' | 'cloudy' | 'rain' | 'storm' | 'heatwave' | 'snow' | 'fog';

export type SeasonType = 'spring' | 'summer' | 'autumn' | 'winter';

export type OverlayMode =
  | 'normal'
  | 'traffic'
  | 'land_value'
  | 'power'
  | 'health'
  | 'transit'
  | 'crime'
  | 'rumors';

export type ToolMode =
  | 'inspect'
  | 'road'
  | 'bike_lane'
  | 'crosswalk'
  | 'residential'
  | 'office'
  | 'cafe'
  | 'shop'
  | 'hospital'
  | 'doctor'
  | 'pharmacy'
  | 'rehab'
  | 'police_station'
  | 'prison'
  | 'school'
  | 'kindergarten'
  | 'market'
  | 'casino'
  | 'gym'
  | 'parking_garage'
  | 'subway_station'
  | 'park'
  | 'forest'
  | 'river'
  | 'demolish'
  | 'power'
  | 'solar_park'
  | 'coal_plant'
  | 'nuclear_plant'
  | 'power_plant'
  | 'power_line'
  | 'substation'
  | 'sewage_pipe'
  | 'sewage_plant'
  | 'pump_station'
  | 'car_dealership'
  | 'cemetery'
  | 'bus_stop'
  | 'crop_field'
  | 'animal_farm'
  | 'recycling_center'
  | 'university'
  | 'stadium'
  | 'courthouse'
  | 'animal_shelter'
  | 'outdoor_pool'
  | 'tornado'
  | 'signal'
  | 'fire'
  | 'cut_power'
  | 'water_burst'
  | 'epidemic'
  | 'klimakleber'
  | 'money_rain'
  | 'rumor';

export type SpeedMultiplier = 0 | 0.5 | 1 | 5 | 30;

export type RumorType =
  | 'park_party'
  | 'free_cake'
  | 'market_crash'
  | 'hat_trend'
  | 'everyone_dance'
  | 'blackout_panic'
  | 'fitness_boom'
  | 'casino_fever'
  | 'bike_wave'
  | 'flu_fear'
  | 'coffee_hype'
  | 'street_fashion';

export type CitizenMood = 'happy' | 'neutral' | 'stressed' | 'angry' | 'curious';

export type IllnessType = 'none' | 'cold' | 'flu' | 'stomach_bug' | 'pneumonia' | 'cancer';

export type AgeGroup = 'baby' | 'toddler' | 'child' | 'adult';

export type BodyMass = 'athletic' | 'average' | 'heavy';

export type PoliticalOrientation = 'left' | 'center' | 'right';

export type CitizenRole = 'citizen' | 'dealer' | 'thief' | 'tourist' | 'activist';

export type CitizenActivity =
  | 'sleep'
  | 'home'
  | 'commute'
  | 'work'
  | 'school'
  | 'kindergarten'
  | 'lunch'
  | 'leisure'
  | 'shopping'
  | 'car_dealership'
  | 'cemetery_visit'
  | 'funeral'
  | 'bus_wait'
  | 'wedding'
  | 'dog_walk'
  | 'stadium_match'
  | 'university_study'
  | 'court_trial'
  | 'gym'
  | 'casino'
  | 'doctor'
  | 'pharmacy'
  | 'rehab'
  | 'prison'
  | 'hospital_birth'
  | 'drug_buy'
  | 'protest'
  | 'klimakleber'
  | 'homeless'
  | 'flee'
  | 'shelter'
  | 'clinic'
  | 'event'
  | 'rumor';

export type CitizenArchetype = 'early_worker' | 'office_pro' | 'creative_cafe' | 'student' | 'entrepreneur';

export type Chronotype = 'early' | 'balanced' | 'nightowl';

export type IconKey =
  | 'moon'
  | 'coffee'
  | 'briefcase'
  | 'tree'
  | 'flame'
  | 'zap'
  | 'alert'
  | 'sparkles'
  | 'music'
  | 'trending_down'
  | 'hat'
  | 'car'
  | 'home'
  | 'heart'
  | 'cloud_rain'
  | 'star'
  | 'hospital'
  | 'graduation'
  | 'store'
  | 'biohazard'
  | 'megaphone'
  | 'shield'
  | 'dice'
  | 'dumbbell'
  | 'pill'
  | 'train'
  | 'plane'
  | 'baby'
  | 'gavel'
  | 'bike'
  | 'radiation'
  | 'newspaper';

export interface CitizenTraits {
  extroversion: number; // 0..100
  aggression: number; // 0..100
  caution: number; // 0..100
  curiosity: number; // 0..100
  gambling: number; // 0..100
  chronotype: Chronotype;
  labels: string[];
}

export interface CitizenAppearance {
  skinColor: string;
  hairColor: string;
  pantsColor: string;
  heightScale: number;
  widthScale: number;
  hasBag: boolean;
}

export interface ScheduleSlot {
  startHour: number;
  endHour: number;
  kind: 'sleep' | 'breakfast' | 'work' | 'lunch' | 'leisure_cafe' | 'leisure_park' | 'errand' | 'evening_home';
  label: string;
}

export interface GridPoint {
  x: number;
  y: number;
}

export interface Tile {
  x: number;
  y: number;
  type: TileType;
  district: DistrictId;
  buildingId: string | null;
  isCourtyard: boolean;
  variant: number;
  name: string;
  landValue: number;
  rent: number;
  condition: number; // 0..100 (smooth roof fading!)
  tier: BuildingTier;
  powered: boolean;
  powerLineCut: boolean;
  hasPowerLine: boolean;
  powerLineType: 'none' | 'underground' | 'overhead';
  powerLoad: number;
  powerDistance: number;
  isSubstation: boolean;
  hasSewagePipe: boolean;
  sewageConnected: boolean;
  sewageLoad: number; // 0..1.5
  sewageOverflow: number; // 0..1
  waterFlood: number; // 0..1
  fire: number; // 0..100
  trafficDensity: number;
  noise: number;
  isRoundabout: boolean;
  hasSignal: boolean;
  signalState: 'ns' | 'ew';
  signalTimer: number;
  hasCrosswalk: boolean;
  hasBikeLane: boolean;
  hasBusStop?: boolean;
  hasStreetLamp?: boolean;
  garbageLevel?: number; // 0..100
  snowDepth?: number; // 0..1 cleared by snowplows
  constructionTimer: number; // >0 = road or building Baustelle blocking traffic/sidewalk
  radiation: number; // 0..100 after nuclear meltdown
  hasParkedCar: boolean;
  parkedCarColor: string;
  occupants: number;
}

export interface Building {
  id: string;
  type: BuildingTileType;
  district: DistrictId;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  cells: GridPoint[];
  courtyardCells: GridPoint[];
  shape: BuildingShape;
  roofStyle: RoofStyle;
  roofColor: string;
  facadeColor: string;
  height: number;
  tier: BuildingTier;
  landValue: number;
  rent: number;
  condition: number;
  powered: boolean;
  sewageConnected: boolean;
  fire: number;
  ownerCitizenId: string | null;
  stock: number; // 0..100 for shops/cafes/markets supplied by trucks
  parkingCapacity: number;
  parkedCount: number;
  constructionProgress: number; // 0..1 (1 = finished)
  occupantIds: string[];
}

export interface DistrictMeta {
  id: DistrictId;
  name: string;
  x: number;
  y: number;
  isRural?: boolean;
}

export interface Citizen {
  id: string;
  name: string;
  age: number;
  birthdayDay?: number;
  ageGroup: AgeGroup;
  role: CitizenRole;
  job: string;
  monthlySalary: number;
  archetype: CitizenArchetype;
  traits: CitizenTraits;
  appearance: CitizenAppearance;
  schedule: ScheduleSlot[];
  money: number;
  homeless: boolean;
  happiness: number;
  crisisTimer: number; // >0 when severely depressed / suicidal risk
  energy: number;
  hunger: number;
  fitness: number; // 0..100
  bodyMass: BodyMass;
  political: PoliticalOrientation;
  mood: CitizenMood;
  illness: IllnessType;
  illnessSeverity: number; // 0..100
  illnessTimer: number;
  hasPrescription: boolean;
  medicatedTimer: number;
  immunityTimer: number;
  addiction: number; // 0..100
  inRehabTimer: number;
  prisonTimer: number;
  wantedLevel: number; // 0..3 (2+ triggers police Razzia!)
  bulliedTimer: number;
  ownedBusinessIds: string[];
  homeTile: GridPoint;
  homeBuildingId: string | null;
  workTile: GridPoint;
  workBuildingId: string | null;
  partnerId: string | null;
  married?: boolean;
  hasDog?: boolean;
  dogColor?: string;
  relationshipDays: number;
  pregnantTimer: number; // >0 counts down to hospital birth
  parentIds: string[];
  childIds: string[];
  friendIds: string[];
  ownedVehicleId: string | null;
  inVehicleId: string | null;
  ridingBicycle: boolean;
  ridingSubwayTimer: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  speed: number;
  targetTile: GridPoint;
  targetLabel: string;
  path: GridPoint[];
  pathIndex: number;
  jaywalking: boolean;
  activity: CitizenActivity;
  activityLabel: string;
  shortActivity: string;
  arrivalShortActivity?: string;
  currentBuildingId?: string | null;
  thought: string;
  thoughtIcon: IconKey;
  rumor: RumorType | null;
  rumorTimer: number;
  rumorCooldown: number;
  hasHat: boolean;
  hatColor: string;
  shirtColor: string;
  umbrellaColor: string;
  stateTimer: number;
  insideBuilding: boolean;
  shelteringFromRain: boolean;
  fleeingFire: boolean;
  dancePhase: number;
  touristStayTimer: number;
}

export type VehicleKind =
  | 'sedan'
  | 'compact'
  | 'motorcycle'
  | 'van'
  | 'truck'
  | 'bus'
  | 'taxi'
  | 'bicycle'
  | 'police_car'
  | 'fire_truck'
  | 'utility_truck'
  | 'ambulance'
  | 'hearse'
  | 'garbage_truck'
  | 'snowplow';

export interface Vehicle {
  id: string;
  kind: VehicleKind;
  color: string;
  x: number;
  y: number;
  angle: number;
  speed: number;
  maxSpeed: number;
  path: GridPoint[];
  pathIndex: number;
  state: 'parked' | 'driving' | 'waiting_signal' | 'waiting_car' | 'working' | 'crashed' | 'seeking_parking';
  stateTimer: number;
  sirenOn: boolean;
  assignedIncidentId: string | null;
  originTile: GridPoint;
  destinationLabel: string;
  destinationTile: GridPoint | null;
  ownerCitizenId: string | null;
  driverCitizenId: string | null;
  passengerIds: string[];
  isRuralBus?: boolean;
  busLineId?: string | null;
  cargoTargetBuildingId?: string | null;
  stuckTimer: number;
}

export interface BusLine {
  id: string;
  name: string;
  color: string;
  stopTiles: GridPoint[];
  isRural: boolean;
}

export interface HelicopterEntity {
  id: string;
  kind?: 'rescue' | 'firefighting';
  x: number;
  y: number;
  altitude: number; // 0..1
  angle: number;
  rotorPhase: number;
  homeTile: GridPoint;
  targetTile: GridPoint | null;
  assignedIncidentId: string | null;
  phase: 'idle' | 'flying_to' | 'hovering' | 'returning';
  timer: number;
}

export interface TornadoEntity {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  remaining: number;
  radius: number;
}

export type StrikeType = 'none' | 'transit' | 'garbage' | 'utilities';

export interface ResearchState {
  points: number;
  fusionGridUnlocked: boolean;
  eMobilityUnlocked: boolean;
  medBreakthroughUnlocked: boolean;
}

export interface GraveRecord {
  id: string;
  citizenName: string;
  ageAtDeath: number;
  cause: string;
  dayOfDeath: number;
  cemeteryBuildingId: string;
  tileX: number;
  tileY: number;
  mournerIds: string[];
}

export interface SubwayLine {
  id: string;
  name: string;
  color: string;
  stationTiles: GridPoint[];
  trainProgress: number; // 0..1 animated smoothly along loop
}

export interface AirplaneEntity {
  id: string;
  x: number;
  y: number;
  angle: number;
  altitude: number; // 0..1
  phase: 'landing' | 'taxiing' | 'takeoff';
  timer: number;
}

export type IncidentType =
  | 'fire'
  | 'power_cut'
  | 'water_burst'
  | 'accident'
  | 'medical'
  | 'crime'
  | 'bullying'
  | 'drug_deal'
  | 'raid'
  | 'klimakleber'
  | 'flood'
  | 'meltdown'
  | 'death';

export interface Incident {
  id: string;
  type: IncidentType;
  tileX: number;
  tileY: number;
  severity: number;
  createdAt: number;
  reported: boolean;
  reportTimer: number;
  witnessedBy: string | null;
  assignedVehicleId: string | null;
  resolved: boolean;
  patientCitizenId?: string | null;
  suspectCitizenId?: string | null;
}

export type CityEventType =
  | 'christmas_market'
  | 'band_festival'
  | 'street_market'
  | 'open_air_cinema'
  | 'city_marathon'
  | 'river_festival'
  | 'flu_outbreak'
  | 'transit_protest'
  | 'new_years_eve'
  | 'river_flood'
  | 'klimakleber_action'
  | 'police_raid'
  | 'football_match'
  | 'weekly_market'
  | 'tornado'
  | 'hailstorm';

export interface CityEvent {
  id: string;
  type: CityEventType;
  title: string;
  description: string;
  tileX: number;
  tileY: number;
  duration: number;
  remaining: number;
  isCrisis?: boolean;
}

export interface MayorProfile {
  name: string;
  party: string;
  orientation: PoliticalOrientation;
  electedDay: number;
  approval: number; // 0..100
  agenda: string;
}

export interface PoliticsState {
  mayor: MayorProfile;
  nextElectionDay: number;
  electionHistory: { day: number; winner: string; party: string; voteShare: number }[];
  voteProjection: { left: number; center: number; right: number };
  lastPolicyNote: string;
}

export interface NewspaperArticle {
  section: 'TITELSTORY' | 'POLITIK' | 'WIRTSCHAFT' | 'STADTGESPRÄCH' | 'CHRONIK';
  headline: string;
  body: string;
}

export interface NewspaperEdition {
  issueNumber: number;
  day: number;
  weekdayLabel: string;
  seasonLabel: string;
  mayorSummary: string;
  weatherBrief: string;
  articles: NewspaperArticle[];
}

export interface PowerEdge {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  load: number;
  energized: boolean;
  isTrunk: boolean;
  lineKind: 'underground' | 'overhead';
}

export interface SewageEdge {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  load: number;
  connected: boolean;
  isMain: boolean;
}

export interface EventEntry {
  id: string;
  timeLabel: string;
  text: string;
  severity: 'info' | 'warning' | 'alert' | 'positive';
  tileX?: number;
  tileY?: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
  kind:
    | 'smoke'
    | 'fire'
    | 'spark'
    | 'water'
    | 'coin'
    | 'rumor'
    | 'heart'
    | 'confetti'
    | 'infection'
    | 'firework'
    | 'lightning';
}

export interface HistoryPoint {
  time: number;
  population: number;
  happiness: number;
  powerPct: number;
  sickCount: number;
}

export interface CityLaws {
  freeTransit: boolean;
  nightCurfew: boolean;
  greenEnergySubsidy: boolean;
  carFreeCenter: boolean;
  universalHealthcare: boolean;
  strictPolicing: boolean;
  festivalCulture: boolean;
}

export interface SimulationSettings {
  taxRate: number; // 0..35
  speedLimit: number; // 20..100 km/h
  talkativeness: number; // 0..100
  disasterRate: number; // 0..100
  emergencyBudget: number; // 50..150 %
  laws?: CityLaws;
}

export interface SelectionTarget {
  kind: 'citizen' | 'vehicle' | 'tile';
  id: string;
}

export interface CameraState {
  x: number;
  y: number;
  zoom: number;
  rotation: number; // radians, adjusted with Middle Mouse drag X
  tilt: number; // 0..1, adjusted with Middle Mouse drag Y
}

export type SoundCue =
  | 'build'
  | 'merge'
  | 'demolish'
  | 'fire'
  | 'zap'
  | 'water'
  | 'coin'
  | 'rumor'
  | 'siren'
  | 'police'
  | 'crash'
  | 'festival'
  | 'epidemic'
  | 'thunder'
  | 'firework'
  | 'election'
  | 'meltdown'
  | 'click';

export type CitizenGodAction =
  | 'make_sick'
  | 'heal'
  | 'make_unhappy'
  | 'make_happy'
  | 'give_money'
  | 'make_poor'
  | 'arrest'
  | 'kill';

export interface WorldState {
  seed: number;
  width: number;
  height: number;
  riverCount: 1 | 2;
  tiles: Tile[];
  buildings: Building[];
  districts: DistrictMeta[];
  substationTiles: GridPoint[];
  subwayLines: SubwayLine[];
  busLines: BusLine[];
  helicopters: HelicopterEntity[];
  graves: GraveRecord[];
  tornado: TornadoEntity | null;
  activeStrike: StrikeType;
  strikeTimer: number;
  research: ResearchState;
  gentrifiedCount: number;
  weddingsCount: number;
  divorcesCount: number;
  trialsCount: number;
  airportTile: GridPoint | null;
  airplanes: AirplaneEntity[];
  citizens: Citizen[];
  vehicles: Vehicle[];
  incidents: Incident[];
  particles: Particle[];
  powerEdges: PowerEdge[];
  sewageEdges: SewageEdge[];
  events: EventEntry[];
  history: HistoryPoint[];
  politics: PoliticsState;
  newspaper: NewspaperEdition;
  recentHeadlines: string[];
  activeCityEvent: CityEvent | null;
  cityEventCooldown: number;
  evacuationTimer: number;
  day: number;
  timeOfDay: number; // 0..24
  season: SeasonType;
  weather: WeatherType;
  weatherTimer: number;
  lightningFlash: number;
  speedMultiplier: SpeedMultiplier;
  treasury: number;
  powerDemandMW: number;
  powerCapacityMW: number;
  powerUsagePct: number;
  blackoutTiles: number;
  sewageDemand: number;
  sewageCapacity: number;
  sewageUsagePct: number;
  unservicedSewageTiles: number;
  deathsCount: number;
  birthsCount: number;
  arrestsCount: number;
  finesCollected: number;
  monopolyOwnerName: string | null;
  settings: SimulationSettings;
  elapsedRealSeconds: number;
  economyTimer: number;
  payrollTimer: number;
  renewalTimer: number;
  incidentTimer: number;
  historyTimer: number;
  nextId: number;
  soundQueue: SoundCue[];
  terrainDirty: boolean;
}

export interface CityStats {
  day: number;
  weekdayLabel: string;
  isWeekend: boolean;
  season: SeasonType;
  seasonLabel: string;
  timeOfDay: number;
  timeLabel: string;
  phaseLabel: string;
  population: number;
  sickCitizens: number;
  homelessCitizens: number;
  addictedCitizens: number;
  prisonersCount: number;
  touristsCount: number;
  avgHappiness: number;
  avgRent: number;
  avgLandValue: number;
  avgNoise: number;
  powerDemandMW: number;
  powerCapacityMW: number;
  powerUsagePct: number;
  blackoutTiles: number;
  substationCount: number;
  sewageDemand: number;
  sewageCapacity: number;
  sewageUsagePct: number;
  unservicedSewageTiles: number;
  sewagePlantCount: number;
  carDealershipCount: number;
  cemeteryCount: number;
  gravesCount: number;
  foodSupplyPct: number;
  avgGarbage: number;
  activeStrike: StrikeType;
  researchPoints: number;
  dogsCount: number;
  weddingsCount: number;
  activeVehicles: number;
  drivingVehicles: number;
  activeIncidents: number;
  unreportedFires: number;
  activeRumors: number;
  treasury: number;
  dailyTaxIncome: number;
  emergencyUpkeep: number;
  buildingCount: number;
  hospitalCount: number;
  policeCount: number;
  subwayStations: number;
  riverCount: 1 | 2;
  mayor: MayorProfile;
  nextElectionDay: number;
  voteProjection: { left: number; center: number; right: number };
  monopolyOwnerName: string | null;
  birthsCount: number;
  deathsCount: number;
  arrestsCount: number;
  evacuationActive: boolean;
  activeCityEvent: CityEvent | null;
}

export interface InspectorPersonLink {
  id: string;
  name: string;
  relation: string;
}

export interface InspectorSnapshot {
  kind: 'citizen' | 'vehicle' | 'tile';
  id: string;
  title: string;
  subtitle: string;
  thoughtIcon?: IconKey;
  thought?: string;
  followable?: boolean;
  traits?: string[];
  healthStatus?: { label: string; color: string };
  citizenBadges?: { label: string; tone: 'neutral' | 'good' | 'warn' | 'danger' }[];
  bars?: { label: string; value: number; color: string }[];
  schedule?: { range: string; label: string; active: boolean; dynamicNote?: string }[];
  peopleLinks?: InspectorPersonLink[];
  rows: { label: string; value: string; accent?: string }[];
}

export const RUMOR_CATALOG: Record<
  RumorType,
  { label: string; icon: IconKey; color: string; thought: string; shortDesc: string }
> = {
  park_party: {
    label: 'Park-Fest',
    icon: 'music',
    color: '#4ea874',
    thought: 'Spontanes Musikfest im Englischen Garten!',
    shortDesc: 'Zieht Menschenmengen in den Park',
  },
  free_cake: {
    label: 'Gratis Kuchen',
    icon: 'coffee',
    color: '#d99138',
    thought: 'Gratis Kuchen in der Kaffeerösterei!',
    shortDesc: 'Ausverkauf & Ansturm auf Cafés',
  },
  market_crash: {
    label: 'Börsencrash',
    icon: 'trending_down',
    color: '#d94d48',
    thought: 'Die Börse stürzt ab – Mieten und Jobs wackeln!',
    shortDesc: 'Panik & Stress in Bürovierteln',
  },
  hat_trend: {
    label: 'Hut-Trend',
    icon: 'hat',
    color: '#a36fd9',
    thought: 'Alle tragen heute klassische Hüte.',
    shortDesc: 'Bürger setzen stilvolle Hüte auf',
  },
  everyone_dance: {
    label: 'Straßentanz',
    icon: 'sparkles',
    color: '#3ba6a0',
    thought: 'Alle tanzen auf der Promenade!',
    shortDesc: 'Hebt die Stimmung in der Nachbarschaft',
  },
  blackout_panic: {
    label: 'Blackout-Panik',
    icon: 'zap',
    color: '#e0a230',
    thought: 'Stromausfall – schnell nach Hause!',
    shortDesc: 'Unruhe und Flucht nach Hause',
  },
  fitness_boom: {
    label: 'Fitness-Welle',
    icon: 'dumbbell',
    color: '#34d399',
    thought: 'Alle trainieren jetzt im Fitnessstudio!',
    shortDesc: 'Ansturm auf Fitnessstudios',
  },
  casino_fever: {
    label: 'Casino-Fieber',
    icon: 'dice',
    color: '#f59e0b',
    thought: 'Heute knacke ich den Jackpot im Grand Casino!',
    shortDesc: 'Lockt Risikofreudige ins Casino',
  },
  bike_wave: {
    label: 'Rad-Trend',
    icon: 'bike',
    color: '#38bdf8',
    thought: 'Fahrrad statt Auto – viel entspannter!',
    shortDesc: 'Mehr Bürger steigen aufs Rad um',
  },
  flu_fear: {
    label: 'Infektionsangst',
    icon: 'biohazard',
    color: '#84cc16',
    thought: 'Lieber Abstand halten und zur Apotheke gehen!',
    shortDesc: 'Bürger meiden dichte Menschenmengen',
  },
  coffee_hype: {
    label: 'Matcha-Hype',
    icon: 'coffee',
    color: '#10b981',
    thought: 'Der neue Spezial-Kaffee in der Altstadt ist genial!',
    shortDesc: 'Belebt Altstadt-Cafés & Markthallen',
  },
  street_fashion: {
    label: 'Mode-Welle',
    icon: 'star',
    color: '#ec4899',
    thought: 'Shopping-Tour durch die Läden der Innenstadt!',
    shortDesc: 'Steigert Einkaufslaune in Läden',
  },
};

export const WEEKDAYS_DE = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'] as const;

export const SEASON_LABELS_DE: Record<SeasonType, string> = {
  spring: 'Frühling',
  summer: 'Sommer',
  autumn: 'Herbst',
  winter: 'Winter',
};

export const WEATHER_LABELS_DE: Record<WeatherType, string> = {
  sun: 'Sonnig',
  cloudy: 'Bewölkt',
  rain: 'Regen',
  storm: 'Gewitter',
  heatwave: 'Hitzewelle',
  snow: 'Schneefall',
  fog: 'Nebel',
};
