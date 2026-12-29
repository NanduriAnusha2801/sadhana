import { Bell, BookOpen, Feather, Flame, Flower2, Heart, Leaf, Moon, Mountain, Star, Sun, type LucideIcon } from "lucide-react";
import type { SlokaIconName } from "@/lib/icons";

const DRAWN: Record<Exclude<SlokaIconName, "om">, LucideIcon> = {
  lotus: Flower2,
  diya: Flame,
  sun: Sun,
  moon: Moon,
  bell: Bell,
  leaf: Leaf,
  mountain: Mountain,
  star: Star,
  feather: Feather,
  book: BookOpen,
  heart: Heart,
};

export function SlokaIcon({ name, size = 24 }: { name: string; size?: number }) {
  const Icon = DRAWN[name as keyof typeof DRAWN];
  if (Icon) return <Icon size={size} strokeWidth={1.6} aria-hidden />;
  return (
    <span aria-hidden lang="sa" className="font-display leading-none" style={{ fontSize: size * 1.15 }}>
      ॐ
    </span>
  );
}
