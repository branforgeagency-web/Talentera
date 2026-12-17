import React from "react";
import {
  Lock, LockOpen, TriangleAlert, Zap, Hourglass, CircleCheck, CircleX, ChartColumn, MapPin, Trophy, Building2, ShieldCheck, Star, Mail,
  CircleDollarSign, User, RefreshCw, Gem, Timer, Target, GraduationCap, Flame, Paperclip, Play, SkipForward, Minus, CircleHelp, Download, Upload,
  Calendar, FolderOpen, Radio, Trash2, Circle, Eye, ScrollText, Rocket, CreditCard, Crown, Pencil, PenLine, BookOpen, Gift, Hand, Phone, Users,
  House, Medal, Info, Menu, Sparkles, Bell, Search, Briefcase, FileText, Video, Globe, Lightbulb, Settings, ThumbsUp, PartyPopper, Bot,
  MessageSquare, Brain, Megaphone, Clock, Camera, Mic, Link2, IdCard, KeyRound, Package, Monitor, SquarePen,
} from "lucide-react";

// Single-path line icons (24x24, stroke = currentColor). Used as <Icon n="check" /> - plain SVG, never emoji.
const PATHS = {
  check: "M20 6 9 17l-5-5",
  x: "M18 6 6 18M6 6l12 12",
  star: "M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4 6.1 20.5l1.2-6.5L2.5 9.4l6.6-.9z",
  arrowUpRight: "M7 17 17 7M8 7h9v9",
  menu: "M4 7h16M4 12h16M4 17h16",
  edit: "M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z",
  medal: "M12 15a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM8.2 13.9 7 23l5-3 5 3-1.2-9.1",
  lock: "M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4",
  unlock: "M5 11h14v10H5zM8 11V7a4 4 0 0 1 7.5-1.3",
  sparkles: "M11 3l1.7 4.6L17.3 9l-4.6 1.7L11 15.3 9.3 10.7 4.7 9l4.6-1.4zM18 14l.9 2.1 2.1.9-2.1.9L18 20l-.9-2.1-2.1-.9 2.1-.9z",
  hourglass: "M6 2h12M6 22h12M7 2v4.5L12 12l-5 5.5V22M17 2v4.5L12 12l5 5.5V22",
  checkCircle: "M22 11.1V12a10 10 0 1 1-5.9-9.1M22 4 12 14l-3-3",
  mapPin: "M21 10c0 7-9 13-9 13S3 17 3 10a9 9 0 0 1 18 0zM12 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6",
  target: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20M12 18a6 6 0 1 0 0-12 6 6 0 0 0 0 12M12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4",
  fileText: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M16 13H8M16 17H8M10 9H8",
  camera: "M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8",
  mic: "M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3zM19 10v2a7 7 0 0 1-14 0v-2M12 19v4M8 23h8",
  eye: "M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6",
  alert: "M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01",
  plus: "M12 5v14M5 12h14",
  user: "M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8",
  upload: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12",
  download: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3",
  briefcase: "M20 7H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2zM16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2",
};

// Extra icons (lucide, also plain SVG), reachable by the names the old emoji were swapped for.
const LUCIDE = {
  lock: Lock, "lock-open": LockOpen, alert: TriangleAlert, zap: Zap, "check-circle": CircleCheck, "x-circle": CircleX, chart: ChartColumn,
  pin: MapPin, trophy: Trophy, building: Building2, shield: ShieldCheck, mail: Mail, money: CircleDollarSign, user: User, refresh: RefreshCw,
  gem: Gem, timer: Timer, graduation: GraduationCap, flame: Flame, paperclip: Paperclip, play: Play, skip: SkipForward, minus: Minus,
  help: CircleHelp, download: Download, upload: Upload, calendar: Calendar, folder: FolderOpen, radio: Radio, trash: Trash2, "dot-red": Circle,
  scroll: ScrollText, rocket: Rocket, card: CreditCard, crown: Crown, pen: PenLine, pencil: Pencil, book: BookOpen, gift: Gift, hand: Hand, phone: Phone,
  users: Users, note: SquarePen, home: House, info: Info, "medal-gold": Medal, "medal-silver": Medal, "medal-bronze": Medal,
  bell: Bell, search: Search, briefcase: Briefcase, file: FileText, video: Video, globe: Globe, lightbulb: Lightbulb, settings: Settings, "thumbs-up": ThumbsUp,
  party: PartyPopper, bot: Bot, message: MessageSquare, brain: Brain, megaphone: Megaphone, clock: Clock, camera: Camera, mic: Mic, link: Link2, id: IdCard,
  key: KeyRound, box: Package, monitor: Monitor, star: Star, eye: Eye, menu: Menu, sparkles: Sparkles, target: Target, hourglass: Hourglass,
};
// names given as `name="..."` that mean one of the line icons above
const ALIAS = { "check-circle": "checkCircle", pin: "mapPin", unlock: "unlock", "lock-open": "unlock", file: "fileText", pencil: "edit" };
const COLORS = { "medal-gold": "#D4A017", "medal-silver": "#94A3B8", "medal-bronze": "#B87333", "dot-red": "#DC2626", flame: "#EA580C", alert: "#D97706", "x-circle": "#DC2626", trophy: "#D4A017", crown: "#D4A017", gem: "#2563EB" };

export default function Icon({ n, name, size = "1em", fill = false, gap = false, color, style, className, title }) {
  const key = n || name;
  const base = { display: "inline-block", verticalAlign: "-0.14em", flex: "none", marginRight: gap ? "0.4em" : undefined, ...style };
  const col = color || COLORS[key];
  // `name` callers (swapped emoji) use the lucide set first; `n` callers keep the original single-path icons.
  const useLucide = !n && LUCIDE[key] && !PATHS[ALIAS[key] || key];
  const d = PATHS[n ? key : (ALIAS[key] || key)];
  if (d && !useLucide) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill={fill ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
        aria-hidden={title ? undefined : "true"} role={title ? "img" : undefined} className={className} style={{ ...base, color: col }}>
        {title ? <title>{title}</title> : null}
        <path d={d} />
      </svg>
    );
  }
  const L = LUCIDE[key];
  if (!L) return null;
  return <L size={size} strokeWidth={2} color={col || "currentColor"} fill={key === "dot-red" ? col : "none"} aria-hidden={title ? undefined : true} className={className} style={base} />;
}

/** Star rating: n filled stars out of `of`. */
export function Stars({ n = 0, of = 5, style }) {
  return (
    <span style={{ display: "inline-flex", gap: 1, verticalAlign: "-0.14em", ...style }} aria-label={`${n} out of ${of} stars`}>
      {Array.from({ length: of }, (_, i) => <Icon key={i} n="star" fill={i < n} style={{ opacity: i < n ? 1 : 0.4 }} />)}
    </span>
  );
}
