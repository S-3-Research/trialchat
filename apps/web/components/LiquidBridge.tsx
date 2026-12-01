"use client";

import { forwardRef, useImperativeHandle, useRef } from "react";
import { animate, motion, useMotionTemplate, useMotionValue, useMotionValueEvent, useTransform } from "motion/react";

/**
 * Hiding Chat doesn't slide it away: the card drains into the ask bar docked
 * under Trials, and showing it again swells the ask bar back into the card —
 * the ask bar *is* the folded Chat. Neither real element moves. This layer
 * bridges them with a contentless droplet in their shared material, shaped
 * by `clip-path` only (no layout): each of its four edges is its own
 * spring, so the edge leading the move arrives first and the trailing one
 * catches up with a little overshoot. That lag is the stretch that reads as
 * liquid, and springs carry their velocity when the move is reversed
 * mid-flight.
 *
 * The caller hides the real destination while the droplet travels and
 * reveals it in `onLanded`, under the droplet, which then fades out.
 */

/** A box as insets from the stage's edges, in px. */
export type LiquidInsets = { top: number; right: number; bottom: number; left: number };

export type LiquidBridgeHandle = {
  /** Ask bar → Chat card. */
  expand: (pill: LiquidInsets, card: LiquidInsets, onLanded: () => void) => void;
  /** Chat card → ask bar. */
  collapse: (card: LiquidInsets, pill: LiquidInsets, onLanded: () => void) => void;
  /** Drops the droplet at once (layout changed under it). */
  cancel: () => void;
};

/**
 * === TUNING KNOBS ===
 * Springs use Motion's duration + bounce form. LEAD drives the edges facing
 * the direction of travel, TRAIL the ones behind (softer and bouncier, so
 * the droplet stretches and settles), SETTLE the edge that only closes a
 * small gap. This plays on every send from the Trials ask bar, so bounce
 * stays low. The delays (seconds) stagger the three beats: gather / flow /
 * swell on the way out, drain / flow / split on the way back.
 *
 * To review in slow motion, run this in the console and reload (remove the
 * key to restore): `localStorage.setItem("trialchat:motion-slow", "5")`.
 * It scales this layer and the panel transitions together.
 */
const LEAD = { type: "spring", duration: 0.35, bounce: 0.1 } as const;
const TRAIL = { type: "spring", duration: 0.45, bounce: 0.25 } as const;
const SETTLE = { type: "spring", duration: 0.35, bounce: 0 } as const;
const EXPAND_DELAY = { lead: 0, trail: 0.04, swell: 0.1, material: 0.08 };
const COLLAPSE_DELAY = { drain: 0.05, lead: 0.08, trail: 0.12, material: 0.1 };
const MATERIAL_S = 0.25;
const FADE_OUT_S = 0.15;
// Landed once every edge is this close to rest: the real element takes over
// while the springs finish their last, invisible stretch of settling.
const LANDED_WITHIN_PX = 1.5;
const LANDED_BELOW_PX_PER_S = 60;
/** How long the droplet takes to cover the Chat card before draining; the card itself hides once covered. */
export const LIQUID_COVER_MS = 100;
// Both ends are fully rounded: the Chat card's corner radius, and half the ask bar's height.
const RADIUS = 28;

const SLOW_STORAGE_KEY = "trialchat:motion-slow";
export function motionSlowFactor(): number {
  if (typeof window === "undefined") return 1;
  const factor = Number(window.localStorage.getItem(SLOW_STORAGE_KEY));
  return factor > 0 ? factor : 1;
}

type Spring = { type: "spring"; duration: number; bounce: number };

export const LiquidBridge = forwardRef<LiquidBridgeHandle>(function LiquidBridge(_, ref) {
  const top = useMotionValue(0);
  const right = useMotionValue(0);
  const bottom = useMotionValue(0);
  const left = useMotionValue(0);
  // 0 = the ask bar's material (white, lifted), 1 = the Chat card's (flat, tinted).
  const material = useMotionValue(0);
  const opacity = useMotionValue(0);
  // Shown in the same frame as its first shape (the real element it stands
  // in for is already gone); out of the tree again once fully faded.
  const display = useMotionValue("none");
  useMotionValueEvent(opacity, "change", (o) => {
    if (o === 0) display.set("none");
  });

  const outline = useMotionTemplate`inset(${top}px ${right}px ${bottom}px ${left}px round ${RADIUS}px)`;
  // The hairline border: the fill sits 1px inside the outline.
  const inward = (v: number) => v + 1;
  const fillTop = useTransform(top, inward);
  const fillRight = useTransform(right, inward);
  const fillBottom = useTransform(bottom, inward);
  const fillLeft = useTransform(left, inward);
  const fill = useMotionTemplate`inset(${fillTop}px ${fillRight}px ${fillBottom}px ${fillLeft}px round ${RADIUS - 1}px)`;
  const lift = useTransform(material, [0, 1], [1, 0]);

  const active = useRef(false);
  const generation = useRef(0);

  useImperativeHandle(ref, () => {
    const play = (
      from: LiquidInsets,
      to: LiquidInsets,
      edges: { edge: keyof LiquidInsets; spring: Spring; delay: number }[],
      look: { from: number; to: number; delay: number },
      coverS: number,
      onLanded: () => void
    ) => {
      const slow = motionSlowFactor();
      const run = ++generation.current;
      const values = { top, right, bottom, left };
      // Reversed mid-flight: carry on from the current shape and velocity, without the staggers.
      const resumed = active.current;
      if (!resumed) {
        (Object.keys(values) as (keyof LiquidInsets)[]).forEach((edge) => values[edge].jump(from[edge]));
        material.jump(look.from);
        opacity.jump(coverS ? 0 : 1);
      }
      active.current = true;
      display.set("block");
      animate(opacity, 1, { duration: (resumed ? 0 : coverS) * slow, ease: "linear" });
      animate(material, look.to, { duration: MATERIAL_S * slow, delay: (resumed ? 0 : look.delay) * slow, ease: "easeOut" });
      edges.forEach(({ edge, spring, delay }) => {
        animate(values[edge], to[edge], { ...spring, duration: spring.duration * slow, delay: (resumed ? 0 : delay) * slow });
      });
      const landed = () =>
        edges.every(
          ({ edge }) =>
            Math.abs(values[edge].get() - to[edge]) < LANDED_WITHIN_PX &&
            Math.abs(values[edge].getVelocity()) < LANDED_BELOW_PX_PER_S / slow
        );
      const watch = () => {
        if (run !== generation.current) return;
        if (!landed()) return void requestAnimationFrame(watch);
        active.current = false;
        onLanded();
        animate(opacity, 0, { duration: FADE_OUT_S * slow, ease: "easeOut" });
      };
      requestAnimationFrame(watch);
    };
    return {
      expand: (pill, card, onLanded) =>
        play(
          pill,
          card,
          [
            { edge: "right", spring: LEAD, delay: EXPAND_DELAY.lead },
            { edge: "left", spring: TRAIL, delay: EXPAND_DELAY.trail },
            { edge: "top", spring: LEAD, delay: EXPAND_DELAY.swell },
            { edge: "bottom", spring: SETTLE, delay: EXPAND_DELAY.swell },
          ],
          { from: 0, to: 1, delay: EXPAND_DELAY.material },
          0,
          onLanded
        ),
      collapse: (card, pill, onLanded) =>
        play(
          card,
          pill,
          [
            { edge: "top", spring: LEAD, delay: COLLAPSE_DELAY.drain },
            { edge: "bottom", spring: SETTLE, delay: COLLAPSE_DELAY.drain },
            { edge: "left", spring: LEAD, delay: COLLAPSE_DELAY.lead },
            { edge: "right", spring: TRAIL, delay: COLLAPSE_DELAY.trail },
          ],
          { from: 1, to: 0, delay: COLLAPSE_DELAY.material },
          LIQUID_COVER_MS / 1000,
          onLanded
        ),
      cancel: () => {
        generation.current++;
        active.current = false;
        [top, right, bottom, left, material, opacity].forEach((value) => value.stop());
        opacity.jump(0);
        display.set("none");
      },
    };
  }, [top, right, bottom, left, material, opacity, display]);

  return (
    <motion.div aria-hidden className="pointer-events-none absolute inset-0 z-[15]" style={{ opacity, display }}>
      {/* The ask bar's soft shadow, cast by the droplet's own shape; gone by the time it's the (flat) card. */}
      <motion.div className="absolute inset-0 [filter:drop-shadow(0_12px_20px_rgb(30_41_59/0.16))] dark:[filter:drop-shadow(0_12px_20px_rgb(0_0_0/0.45))]" style={{ opacity: lift }}>
        <motion.div className="absolute inset-0 bg-slate-200 dark:bg-slate-700" style={{ clipPath: outline }} />
      </motion.div>
      <motion.div className="absolute inset-0 bg-slate-200 dark:bg-slate-700" style={{ clipPath: outline }} />
      <motion.div className="absolute inset-0 bg-white dark:bg-slate-900" style={{ clipPath: fill }} />
      {/* Solid stand-ins for the docked Chat card's surface (see PANEL_CARD_SECONDARY_CLASS in AssistantPanel.tsx). */}
      <motion.div className="absolute inset-0 bg-[#f8fafc] dark:bg-[rgb(9_15_33)]" style={{ clipPath: fill, opacity: material }} />
    </motion.div>
  );
});
