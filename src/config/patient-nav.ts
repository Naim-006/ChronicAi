import {
  Activity,
  Calendar,
  Clock,
  FileText,
  Home,
  MoreHorizontal,
  Pill,
  Settings,
  ShieldCheck,
  Stethoscope,
  User,
} from "lucide-react";
import type React from "react";

export interface PatientNavItem {
  name: string;
  translationKey?: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  matchExact?: boolean;
  activeAliases?: string[];
}

export interface PatientNavSection {
  title: string;
  items: PatientNavItem[];
}

export interface PatientMobileTab {
  name: string;
  translationKey?: string;
  href?: string;
  icon: React.ComponentType<{ className?: string }>;
  matchExact?: boolean;
  activeAliases?: string[];
  isCenterCopilot?: boolean;
  action?: "openDrawer";
}

export const PATIENT_NAV_SECTIONS: PatientNavSection[] = [
  {
    title: "Daily Care",
    items: [
      {
        name: "Home",
        translationKey: "nav.home",
        href: "/dashboard",
        icon: Home,
        matchExact: true,
      },
      {
        name: "Medications",
        translationKey: "nav.meds",
        href: "/medications",
        icon: Pill,
      },
      {
        name: "Vitals & Trends",
        translationKey: "nav.analytics",
        href: "/metrics",
        icon: Activity,
      },
      {
        name: "Chronic Care",
        translationKey: "nav.chronic_care",
        href: "/chronic-care",
        icon: ShieldCheck,
        activeAliases: ["/screenings"],
      },
    ],
  },
  {
    title: "Records & AI",
    items: [
      {
        name: "AI Copilot",
        translationKey: "nav.copilot",
        href: "/assistant",
        icon: Stethoscope,
      },
      {
        name: "Medical Vault",
        translationKey: "nav.records",
        href: "/vault",
        icon: FileText,
      },
      {
        name: "Timeline",
        translationKey: "nav.timeline",
        href: "/timeline",
        icon: Clock,
        activeAliases: ["/summaries"],
      },
    ],
  },
  {
    title: "Visits & Sharing",
    items: [
      {
        name: "Appointments",
        translationKey: "nav.appointments",
        href: "/appointments",
        icon: Calendar,
      },
      {
        name: "Health ID & Access",
        translationKey: "nav.profile",
        href: "/profile",
        icon: User,
      },
    ],
  },
];

export const PATIENT_SETTINGS_ITEM: PatientNavItem = {
  name: "Settings",
  translationKey: "nav.settings",
  href: "/settings",
  icon: Settings,
};

export const PATIENT_MOBILE_TABS: PatientMobileTab[] = [
  {
    name: "Home",
    translationKey: "nav.home",
    href: "/dashboard",
    icon: Home,
    matchExact: true,
  },
  {
    name: "Medications",
    translationKey: "nav.short_meds",
    href: "/medications",
    icon: Pill,
  },
  {
    name: "AI",
    translationKey: "nav.short_copilot",
    href: "/assistant",
    icon: Stethoscope,
    isCenterCopilot: true,
  },
  {
    name: "Doctors",
    translationKey: "nav.appointments",
    href: "/appointments",
    icon: Calendar,
  },
  {
    name: "More",
    translationKey: "nav.more",
    icon: MoreHorizontal,
    action: "openDrawer",
  },
];

export function isPatientNavItemActive(
  pathname: string,
  item: { href?: string; matchExact?: boolean; activeAliases?: string[] }
): boolean {
  if (!item.href) return false;
  if (item.matchExact) {
    return pathname === item.href;
  }
  if (pathname === item.href || pathname.startsWith(`${item.href}/`)) {
    return true;
  }
  if (item.activeAliases?.some((alias) => pathname === alias || pathname.startsWith(`${alias}/`))) {
    return true;
  }
  return false;
}
