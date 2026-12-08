import React from 'react';
import Svg, { Circle, Path, Polygon } from 'react-native-svg';

/** Wayla: smiling gold 8-point star */
export function Mascot({ size = 36 }: { size?: number }) {
  const pts = Array.from({ length: 16 }, (_, i) => {
    const r = i % 2 === 0 ? 46 : 34;
    const a = (Math.PI / 8) * i - Math.PI / 2;
    return `${50 + r * Math.cos(a)},${50 + r * Math.sin(a)}`;
  }).join(' ');
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" accessibilityLabel="Wayla">
      <Polygon points={pts} fill="#E9C987" stroke="#B88A2E" strokeWidth={2} strokeLinejoin="round" />
      <Circle cx={40} cy={46} r={4} fill="#5E0B24" />
      <Circle cx={60} cy={46} r={4} fill="#5E0B24" />
      <Path d="M38 58q12 10 24 0" stroke="#5E0B24" strokeWidth={4} fill="none" strokeLinecap="round" />
    </Svg>
  );
}
