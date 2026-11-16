"use client";
import BlurText from "@/components/reactbits/BlurText";
import CountUp from "@/components/reactbits/CountUp";

/**
 * Odometer-style number that rolls up once when the page loads, grouped the Indian way (1,57,528.89).
 * Screen readers get the final value straight away.
 */
export function Odometer({
  value,
  prefix,
  decimals = 0,
}: {
  value: number;
  prefix?: string;
  decimals?: number;
}) {
  return (
    <CountUp
      to={value}
      mode="roll"
      trigger="load"
      duration={1.3}
      easing="expo"
      separator=","
      grouping="indian"
      decimals={decimals}
      prefix={prefix}
    />
  );
}

/**
 * Rupees from paise, counting up once on load. Plain counting rather than the odometer roll: rolling
 * columns are as wide as the widest digit, which leaves gaps around narrow digits in the display face.
 */
export function RupeeOdometer({ paise }: { paise: number }) {
  return (
    <CountUp
      to={paise / 100}
      trigger="load"
      duration={1.3}
      easing="expo"
      separator=","
      grouping="indian"
      decimals={2}
      prefix="₹"
    />
  );
}

/** A heading's words sharpen into place once, on load. */
export function RevealText({ text }: { text: string }) {
  return (
    <BlurText
      as="span"
      text={text}
      animateBy="words"
      direction="bottom"
      delay={90}
      distance={12}
      blur={8}
      trigger="load"
    />
  );
}
