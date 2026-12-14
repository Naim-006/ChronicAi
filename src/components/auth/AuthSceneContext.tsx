"use client";

import React, { createContext, useContext, useState, useCallback } from "react";

interface AuthSceneContextValue {
  isCardHovered: boolean;
  setCardHovered: (v: boolean) => void;
  isCardFocused: boolean;
  setCardFocused: (v: boolean) => void;
  isCardEngaged: boolean;
  roleMode: "doctor" | "patient";
  setRoleMode: (mode: "doctor" | "patient") => void;
  pulseKey: number;
  triggerOrbitPulse: () => void;
}

const AuthSceneContext = createContext<AuthSceneContextValue>({
  isCardHovered: false,
  setCardHovered: () => {},
  isCardFocused: false,
  setCardFocused: () => {},
  isCardEngaged: false,
  roleMode: "patient",
  setRoleMode: () => {},
  pulseKey: 0,
  triggerOrbitPulse: () => {},
});

export function AuthSceneProvider({ children }: { children: React.ReactNode }) {
  const [isCardHovered, setCardHovered] = useState(false);
  const [isCardFocused, setCardFocused] = useState(false);
  const [roleMode, setRoleMode] = useState<"doctor" | "patient">("patient");
  const [pulseKey, setPulseKey] = useState(0);

  const triggerOrbitPulse = useCallback(() => {
    setPulseKey((k) => k + 1);
  }, []);

  return (
    <AuthSceneContext.Provider
      value={{
        isCardHovered,
        setCardHovered,
        isCardFocused,
        setCardFocused,
        isCardEngaged: isCardHovered || isCardFocused,
        roleMode,
        setRoleMode,
        pulseKey,
        triggerOrbitPulse,
      }}
    >
      {children}
    </AuthSceneContext.Provider>
  );
}

export function useAuthScene() {
  return useContext(AuthSceneContext);
}
