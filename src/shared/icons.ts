// Icons a pack may name in manifest.icon (lucide-react names). The renderer ships exactly these, so the whole
// icon set is not bundled; unknown names fall back to BookOpen. Pack Studio prompts list them for the model.
export const PACK_ICON_NAMES = [
  'BookOpen', 'Database', 'Cpu', 'Server', 'Cloud', 'Code', 'Terminal', 'GitBranch',
  'Shield', 'Network', 'Wrench', 'Bug', 'Brain', 'Bot', 'Calculator', 'Receipt',
  'Landmark', 'Briefcase', 'GraduationCap', 'Globe', 'Layers', 'Rocket', 'Scale', 'Lightbulb',
  'Activity', 'Boxes', 'Lock', 'KeyRound', 'Gauge', 'Microscope', 'FlaskConical', 'Languages',
  'Music', 'Palette', 'HeartPulse', 'Stethoscope', 'Plane', 'Camera', 'Mail', 'MessageSquare',
  'Users', 'LineChart', 'BarChart3', 'PieChart', 'Wallet', 'Coins', 'Package', 'Truck',
  'Factory', 'Leaf', 'Atom', 'Binary', 'Braces', 'FileCode', 'HardDrive', 'Monitor',
  'Smartphone', 'Wifi', 'Zap', 'Target', 'Compass', 'Map', 'Library', 'Book',
  'PenTool', 'Hammer', 'Cog'
] as const
export type PackIconName = (typeof PACK_ICON_NAMES)[number]
