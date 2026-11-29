"use client";

import React, { useEffect, useState, useRef } from "react";

export interface SplashScreenProps {
  message?: string;
  isReconnecting?: boolean;
  onRetry?: () => void;
  onSignOut?: () => void;
  fadeOut?: boolean;
}

export function SplashScreen({
  isReconnecting = false,
  onRetry,
  onSignOut,
  fadeOut = false,
}: SplashScreenProps) {
  const [mounted, setMounted] = useState(false);
  const [mouseTilt, setMouseTilt] = useState({ x: 0, y: 0 });
  const hasMovedMouse = useRef(false);

  useEffect(() => {
    setMounted(true);

    const handleMouseMove = (e: MouseEvent) => {
      hasMovedMouse.current = true;
      // Senior UI/UX micro-parallax: subtle interactive tilt (+-4 degrees max)
      const normX = (e.clientX / window.innerWidth - 0.5) * 8;
      const normY = (e.clientY / window.innerHeight - 0.5) * -8;
      setMouseTilt({ x: normX, y: normY });
    };

    window.addEventListener("mousemove", handleMouseMove, { passive: true });
    return () => window.removeEventListener("mousemove", handleMouseMove);
  }, []);

  const brandLetters = ["S", "O", "N", "R", "A", "T"];

  return (
    <div
      className={`fixed inset-0 z-[9999] flex flex-col items-center justify-center bg-[#010409] select-none transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ${
        fadeOut
          ? "opacity-0 scale-[1.03] translate-y-[-6px] blur-[3px] pointer-events-none"
          : "opacity-100 scale-100 translate-y-0 blur-0 pointer-events-auto"
      }`}
      aria-label="Opening Sonrat"
      role="status"
    >
      {/* Antigravity Spatial Canvas */}
      <div className="relative flex flex-col items-center justify-center pointer-events-auto">
        {/* Interactive Smooth Micro-Parallax Stage */}
        <div
          className="relative flex flex-col items-center justify-center"
          style={{
            transform: `translate3d(${mouseTilt.x * 0.75}px, ${mouseTilt.y * 0.75}px, 0)`,
            transition: "transform 0.4s cubic-bezier(0.16, 1, 0.3, 1)",
            willChange: "transform",
          }}
        >
          {/* Custom Specular Shimmering Ribbon Mark & Weightless Levitation */}
          <div
            className="relative flex items-center justify-center"
            style={{
              animation: "sonrat-mark-emerge 0.65s cubic-bezier(0.16, 1, 0.3, 1) forwards",
            }}
          >
            <div
              className="relative flex items-center justify-center"
              style={{
                animation: "sonrat-ribbon-breathe 4.5s ease-in-out infinite",
                willChange: "transform",
              }}
            >
              {/* High-Definition True-Alpha Retina Brand Ribbon Mark */}
              <img
                src="/sonrat-mark-hd.png"
                alt="Sonrat"
                width={126}
                height={196}
                className="w-[114px] h-[178px] sm:w-[126px] sm:h-[196px] object-contain select-none pointer-events-none"
                draggable={false}
              />

              {/* Specular Liquid Light Shimmer Masked across Curves */}
              <div
                className="absolute inset-0 pointer-events-none overflow-hidden"
                style={{
                  WebkitMaskImage: "url('/sonrat-mark-hd.png')",
                  maskImage: "url('/sonrat-mark-hd.png')",
                  WebkitMaskSize: "contain",
                  maskSize: "contain",
                  WebkitMaskRepeat: "no-repeat",
                  maskRepeat: "no-repeat",
                  WebkitMaskPosition: "center",
                  maskPosition: "center",
                }}
                aria-hidden="true"
              >
                <div
                  className="absolute -top-[60%] -left-[80%] w-[260%] h-[220%]"
                  style={{
                    background:
                      "linear-gradient(120deg, transparent 35%, rgba(255,255,255,0.0) 42%, rgba(255,255,255,0.45) 50%, rgba(255,255,255,0.85) 52%, rgba(255,255,255,0.45) 54%, rgba(255,255,255,0.0) 60%, transparent 70%)",
                    animation: "sonrat-specular-sweep 3.8s cubic-bezier(0.4, 0, 0.2, 1) infinite",
                    mixBlendMode: "color-dodge",
                  }}
                />
              </div>
            </div>
          </div>

          {/* Choreographed Typographic Synthesis "S O N R A T" */}
          <div className="mt-5 flex items-center justify-center tracking-[0.42em] pl-[0.42em]">
            {brandLetters.map((char, index) => (
              <span
                key={`${char}-${index}`}
                className="inline-block text-base sm:text-lg font-bold text-white select-none"
                style={{
                  opacity: 0,
                  animation:
                    "sonrat-glyph-reveal 0.48s cubic-bezier(0.16, 1, 0.3, 1) forwards, sonrat-brand-breathe 4.5s ease-in-out infinite 1.4s",
                  animationDelay: `${0.26 + index * 0.055}s, ${1.4 + index * 0.055}s`,
                }}
              >
                {char}
              </span>
            ))}
          </div>

          {/* Enterprise Workspace Subtitle */}
          <span
            className="mt-2.5 text-[9.5px] sm:text-[10px] tracking-[0.28em] font-semibold text-zinc-400/80 uppercase select-none"
            style={{
              opacity: 0,
              animation:
                "sonrat-glyph-reveal 0.6s cubic-bezier(0.16, 1, 0.3, 1) forwards 0.65s",
            }}
          >
            ENTERPRISE WORKSPACE
          </span>
        </div>

        {/* Reconnecting State (Shown ONLY when connection is lost) */}
        {isReconnecting && (
          <div className="mt-6 flex flex-col items-center gap-3 px-4 text-center animate-fade-in">
            <div className="inline-flex items-center gap-2 rounded-full border border-amber-500/20 bg-amber-500/10 px-3.5 py-1 text-xs font-semibold text-amber-400">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-400 opacity-75"></span>
                <span className="relative inline-flex h-2 w-2 rounded-full bg-amber-500"></span>
              </span>
              <span>Connecting to Sonrat Services</span>
            </div>

            <p className="max-w-xs text-xs text-zinc-400">
              The connection is reconnecting. Your session is preserved.
            </p>

            <div className="mt-2 flex flex-wrap items-center justify-center gap-2.5">
              {onRetry && (
                <button
                  type="button"
                  onClick={onRetry}
                  className="inline-flex h-8 items-center justify-center rounded-lg bg-violet-600 px-4 text-xs font-semibold text-white shadow-lg shadow-violet-600/25 transition-all hover:bg-violet-500 active:scale-95"
                >
                  Retry Connection
                </button>
              )}
              {onSignOut && (
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex h-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900/60 px-3.5 text-xs font-medium text-zinc-400 transition-colors hover:border-zinc-700 hover:text-zinc-200"
                >
                  Sign In with Another Account
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
