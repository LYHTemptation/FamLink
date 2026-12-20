import React from 'react';
import Svg, { Circle, Path, Defs, RadialGradient, Stop, Ellipse, G } from 'react-native-svg';

export interface ExpressiveBubbleProps {
  level: number;
  radius: number;
  color: string;
  stroke: string;
}

/**
 * 9단계 이모지-프리 커스텀 벡터 버블 캐릭터 (수박게임 / 토스 스타일 광택 & 표정)
 * React.memo로 감싸 물리 루프 중 불필요한 SVG 재계산을 최소화합니다.
 */
const BubbleTierArtwork = React.memo(function BubbleTierArtwork({
  level,
  radius,
  color,
  stroke,
}: ExpressiveBubbleProps) {
  const size = radius * 2;
  const cx = radius;
  const cy = radius;
  const eyeOffsetX = radius * 0.27;
  const eyeY = radius * 0.94;
  const eyeR = Math.max(1.8, radius * 0.085);
  const cheekOffsetX = radius * 0.44;
  const cheekY = radius * 1.1;
  const cheekRx = Math.max(2.2, radius * 0.12);
  const cheekRy = Math.max(1.4, radius * 0.075);
  const gradId = `exp_bubble_grad_${level}`;

  return (
    <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <Defs>
        <RadialGradient id={gradId} cx="32%" cy="28%" r="72%">
          <Stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.92" />
          <Stop offset="38%" stopColor={color} stopOpacity="0.88" />
          <Stop offset="100%" stopColor={stroke} stopOpacity="0.96" />
        </RadialGradient>
      </Defs>

      {/* 본체 구체 */}
      <Circle
        cx={cx}
        cy={cy}
        r={Math.max(4, radius - 1.5)}
        fill={`url(#${gradId})`}
        stroke={stroke}
        strokeWidth={radius >= 45 ? 2.5 : 1.8}
      />

      {/* 상단 글래스 하이라이트 */}
      <Ellipse
        cx={cx - radius * 0.28}
        cy={cy - radius * 0.42}
        rx={radius * 0.24}
        ry={radius * 0.12}
        fill="#FFFFFF"
        opacity="0.65"
        transform={`rotate(-25 ${cx - radius * 0.28} ${cy - radius * 0.42})`}
      />
      <Circle
        cx={cx - radius * 0.48}
        cy={cy - radius * 0.22}
        r={Math.max(1.2, radius * 0.06)}
        fill="#FFFFFF"
        opacity="0.7"
      />

      {/* 7~9단계 상단 미니 왕관 / 별 장식 */}
      {level >= 7 && (
        <G>
          <Path
            d={`M ${cx - radius * 0.24} ${cy - radius * 0.56} L ${cx - radius * 0.18} ${cy - radius * 0.78} L ${cx - radius * 0.05} ${cy - radius * 0.65} L ${cx} ${cy - radius * 0.84} L ${cx + radius * 0.05} ${cy - radius * 0.65} L ${cx + radius * 0.18} ${cy - radius * 0.78} L ${cx + radius * 0.24} ${cy - radius * 0.56} Z`}
            fill={level === 9 ? '#FEF08A' : '#FDE047'}
            stroke="#B45309"
            strokeWidth={1.2}
          />
        </G>
      )}

      {/* 양쪽 볼터치 */}
      <Ellipse
        cx={cx - cheekOffsetX}
        cy={cheekY}
        rx={cheekRx}
        ry={cheekRy}
        fill="#FF6B47"
        opacity="0.34"
      />
      <Ellipse
        cx={cx + cheekOffsetX}
        cy={cheekY}
        rx={cheekRx}
        ry={cheekRy}
        fill="#FF6B47"
        opacity="0.34"
      />

      {/* 단계별 귀여운 표정 */}
      {level === 1 || level === 2 ? (
        // 1~2단계: 똘망똘망 점 눈 + 작은 'ω' 미소
        <G>
          <Circle cx={cx - eyeOffsetX} cy={eyeY} r={eyeR} fill="#1C1917" />
          <Circle cx={cx + eyeOffsetX} cy={eyeY} r={eyeR} fill="#1C1917" />
          <Circle cx={cx - eyeOffsetX - eyeR * 0.3} cy={eyeY - eyeR * 0.3} r={eyeR * 0.35} fill="#FFFFFF" />
          <Circle cx={cx + eyeOffsetX - eyeR * 0.3} cy={eyeY - eyeR * 0.3} r={eyeR * 0.35} fill="#FFFFFF" />
          <Path
            d={`M ${cx - radius * 0.12} ${cy + radius * 0.16} Q ${cx} ${cy + radius * 0.28} ${cx + radius * 0.12} ${cy + radius * 0.16}`}
            stroke="#1C1917"
            strokeWidth={Math.max(1.4, radius * 0.065)}
            strokeLinecap="round"
            fill="none"
          />
        </G>
      ) : level === 3 || level === 4 ? (
        // 3~4단계: 반달 웃는 눈 (^ ^) + 방긋 입
        <G>
          <Path
            d={`M ${cx - eyeOffsetX - eyeR * 1.1} ${eyeY + eyeR * 0.2} Q ${cx - eyeOffsetX} ${eyeY - eyeR * 1.2} ${cx - eyeOffsetX + eyeR * 1.1} ${eyeY + eyeR * 0.2}`}
            stroke="#1C1917"
            strokeWidth={Math.max(1.6, radius * 0.065)}
            strokeLinecap="round"
            fill="none"
          />
          <Path
            d={`M ${cx + eyeOffsetX - eyeR * 1.1} ${eyeY + eyeR * 0.2} Q ${cx + eyeOffsetX} ${eyeY - eyeR * 1.2} ${cx + eyeOffsetX + eyeR * 1.1} ${eyeY + eyeR * 0.2}`}
            stroke="#1C1917"
            strokeWidth={Math.max(1.6, radius * 0.065)}
            strokeLinecap="round"
            fill="none"
          />
          <Path
            d={`M ${cx - radius * 0.14} ${cy + radius * 0.14} Q ${cx} ${cy + radius * 0.32} ${cx + radius * 0.14} ${cy + radius * 0.14} Z`}
            fill="#1C1917"
          />
        </G>
      ) : level === 5 || level === 6 ? (
        // 5~6단계: 한쪽 윙크 + 활짝 미소
        <G>
          <Circle cx={cx - eyeOffsetX} cy={eyeY} r={eyeR} fill="#1C1917" />
          <Circle cx={cx - eyeOffsetX - eyeR * 0.28} cy={eyeY - eyeR * 0.28} r={eyeR * 0.35} fill="#FFFFFF" />
          <Path
            d={`M ${cx + eyeOffsetX - eyeR * 1.1} ${eyeY} Q ${cx + eyeOffsetX} ${eyeY - eyeR * 1.1} ${cx + eyeOffsetX + eyeR * 1.1} ${eyeY}`}
            stroke="#1C1917"
            strokeWidth={Math.max(1.8, radius * 0.06)}
            strokeLinecap="round"
            fill="none"
          />
          <Path
            d={`M ${cx - radius * 0.15} ${cy + radius * 0.14} Q ${cx} ${cy + radius * 0.34} ${cx + radius * 0.15} ${cy + radius * 0.14}`}
            stroke="#1C1917"
            strokeWidth={Math.max(1.8, radius * 0.06)}
            strokeLinecap="round"
            fill="none"
          />
        </G>
      ) : (
        // 7~9단계: 반짝이는 큰 눈 + 당당한 미소
        <G>
          <Circle cx={cx - eyeOffsetX} cy={eyeY} r={eyeR * 1.15} fill="#1C1917" />
          <Circle cx={cx + eyeOffsetX} cy={eyeY} r={eyeR * 1.15} fill="#1C1917" />
          <Circle cx={cx - eyeOffsetX - eyeR * 0.35} cy={eyeY - eyeR * 0.35} r={eyeR * 0.42} fill="#FFFFFF" />
          <Circle cx={cx + eyeOffsetX - eyeR * 0.35} cy={eyeY - eyeR * 0.35} r={eyeR * 0.42} fill="#FFFFFF" />
          <Circle cx={cx - eyeOffsetX + eyeR * 0.32} cy={eyeY + eyeR * 0.3} r={eyeR * 0.22} fill="#FFFFFF" />
          <Circle cx={cx + eyeOffsetX + eyeR * 0.32} cy={eyeY + eyeR * 0.3} r={eyeR * 0.22} fill="#FFFFFF" />
          <Path
            d={`M ${cx - radius * 0.18} ${cy + radius * 0.15} Q ${cx} ${cy + radius * 0.38} ${cx + radius * 0.18} ${cy + radius * 0.15} Z`}
            fill="#DC2626"
            stroke="#1C1917"
            strokeWidth={1.6}
          />
        </G>
      )}
    </Svg>
  );
});

export default BubbleTierArtwork;
