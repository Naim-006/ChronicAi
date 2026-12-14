"use client";

import React from "react";
import {
  Activity,
  Calendar,
  Clock,
  FileText,
  HeartPulse,
  Home,
  Layers,
  Pill,
  Settings,
  ShieldCheck,
  Stethoscope,
  User,
  UserCheck,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { PortalGlassSidebar } from "./PortalGlassSidebar";

export function DesktopNavRail() {
  const { user, profile, isDoctor, signOut } = useAuth();

  const displayName =
    profile?.full_name ||
    user?.user_metadata?.full_name ||
    user?.email?.split("@")[0] ||
    "Patient";
  const initials = displayName
    .split(" ")
    .map((n: string) => n[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const currentAvatar =
    profile?.avatar_url ||
    (profile?.preferences as any)?.avatar_url ||
    (user?.user_metadata?.avatar_url as string) ||
    (user?.user_metadata?.picture as string) ||
    null;

  return (
    <PortalGlassSidebar
      portalBadge="PATIENT"
      homeHref="/dashboard"
      activePortal="patient"
      layoutIdPrefix="patient-pulse"
      notificationsHref="/notifications"
      navGroups={[
        [
          { name: "Home", href: "/dashboard", icon: Home },
          { name: "Ask AI", href: "/assistant", icon: Stethoscope },
          { name: "Records", href: "/vault", icon: FileText },
          { name: "Medications", href: "/medications", icon: Pill },
          { name: "Appointments", href: "/appointments", icon: Calendar },
          { name: "Health", href: "/metrics", icon: Activity },
        ],
      ]}
      moreGroup={{
        label: "More",
        icon: Layers,
        items: [
          { name: "Medical Timeline", href: "/timeline", icon: Clock },
          { name: "Chronic Care", href: "/chronic-care", icon: ShieldCheck },
          { name: "Health Screenings", href: "/screenings", icon: HeartPulse },
          { name: "Healthcare Provider", href: "/doctors", icon: UserCheck },
        ],
      }}
      showPortalSwitch={Boolean(isDoctor)}
      userName={displayName}
      userSubtitle="Health Profile"
      userInitials={initials || "P"}
      avatarUrl={currentAvatar}
      popoverItems={[
        { name: "Health Profile", href: "/profile", icon: User },
        { name: "Settings", href: "/settings", icon: Settings },
      ]}
      onSignOut={signOut}
    />
  );
}
