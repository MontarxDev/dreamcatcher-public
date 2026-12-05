import type { LucideIcon } from "lucide-react";
import {
  Brain,
  Clapperboard,
  Eye,
  Feather,
  FileText,
  Globe,
  Heart,
  MessageCircle,
  MessagesSquare,
  ScanSearch,
  Sparkles,
  Tag,
  Zap,
} from "lucide-react";

const ICONS: Record<string, LucideIcon> = {
  Eye,
  MessageCircle,
  Clapperboard,
  ScanSearch,
  Feather,
  Heart,
  Zap,
  FileText,
  Brain,
  Globe,
  MessagesSquare,
  Tag,
};

export function StoryToolIcon({
  name,
  className = "size-4",
}: {
  name: string;
  className?: string;
}) {
  const Icon = ICONS[name] ?? Sparkles;
  return <Icon className={className} aria-hidden />;
}
