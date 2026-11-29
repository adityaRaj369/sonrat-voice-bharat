// Hook to toggle dark mode - unified with useInvertMode
import { useCallback } from "react";
import { useInvertMode } from "./useInvertMode";

export function useTheme() {
  const [isDark, setIsDark] = useInvertMode();

  const toggleTheme = useCallback(() => {
    setIsDark((prev) => !prev);
  }, [setIsDark]);

  return { toggleTheme, isDark };
}
