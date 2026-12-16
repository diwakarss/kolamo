import { BookOpen, Database, Cpu, Server, Cloud, Code, Terminal, GitBranch, Shield, Network, Wrench, Bug, Brain, Bot, Calculator, Receipt, Landmark, Briefcase, GraduationCap, Globe, Layers, Rocket, Scale, Lightbulb, Activity, Boxes, Lock, KeyRound, Gauge, Microscope, FlaskConical, Languages, Music, Palette, HeartPulse, Stethoscope, Plane, Camera, Mail, MessageSquare, Users, LineChart, BarChart3, PieChart, Wallet, Coins, Package, Truck, Factory, Leaf, Atom, Binary, Braces, FileCode, HardDrive, Monitor, Smartphone, Wifi, Zap, Target, Compass, Map, Library, Book, PenTool, Hammer, Cog, type LucideProps } from 'lucide-react'
import type { ComponentType } from 'react'
import { PACK_ICON_NAMES } from '../../../shared/icons'

export const PACK_ICONS: Record<string, ComponentType<LucideProps>> = { BookOpen, Database, Cpu, Server, Cloud, Code, Terminal, GitBranch, Shield, Network, Wrench, Bug, Brain, Bot, Calculator, Receipt, Landmark, Briefcase, GraduationCap, Globe, Layers, Rocket, Scale, Lightbulb, Activity, Boxes, Lock, KeyRound, Gauge, Microscope, FlaskConical, Languages, Music, Palette, HeartPulse, Stethoscope, Plane, Camera, Mail, MessageSquare, Users, LineChart, BarChart3, PieChart, Wallet, Coins, Package, Truck, Factory, Leaf, Atom, Binary, Braces, FileCode, HardDrive, Monitor, Smartphone, Wifi, Zap, Target, Compass, Map, Library, Book, PenTool, Hammer, Cog }

/** Renders a pack icon by name ("Database", "Cpu"); falls back to BookOpen for names outside PACK_ICON_NAMES. */
export function PackIcon({ name, ...props }: { name: string } & LucideProps): JSX.Element {
  const Cmp = PACK_ICONS[name] ?? BookOpen
  return <Cmp {...props} />
}

export { PACK_ICON_NAMES }
