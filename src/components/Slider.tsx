/**
 * Slider em JS puro (o sistema de responder do RN): sem dependência nativa nova, o
 * APK continua sendo só repack. Arrastar ou tocar no trilho escolhe o valor.
 */
import { useRef, useState } from 'react';
import { StyleSheet, View, type GestureResponderEvent } from 'react-native';
import { useTheme } from 'react-native-paper';

type Props = {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  disabled?: boolean;
  /** Um ponto em cada passo: bom para poucos valores (0 a 10). */
  marks?: boolean;
  accessibilityLabel?: string;
};

const THUMB = 22;
const TRACK = 6;

export function Slider({ value, min, max, step = 1, onChange, disabled, marks, accessibilityLabel }: Props) {
  const theme = useTheme();
  const [width, setWidth] = useState(0);

  // Onde o dedo começou: no trilho (locationX) e na tela (pageX). No movimento, só o
  // pageX é confiável, porque o locationX passa a ser relativo ao que estiver embaixo.
  const start = useRef({ x: 0, pageX: 0 });
  const valueAt = (x: number) => {
    if (width <= 0) return min;
    const ratio = Math.min(1, Math.max(0, x / width));
    return Math.min(max, Math.max(min, min + Math.round((ratio * (max - min)) / step) * step));
  };
  const emit = (x: number) => {
    const next = valueAt(x);
    if (next !== value) onChange(next);
  };
  const onGrant = (event: GestureResponderEvent) => {
    start.current = { x: event.nativeEvent.locationX - THUMB / 2, pageX: event.nativeEvent.pageX };
    emit(start.current.x);
  };
  const onMove = (event: GestureResponderEvent) =>
    emit(start.current.x + event.nativeEvent.pageX - start.current.pageX);

  const span = Math.max(1, max - min);
  const ratio = Math.min(1, Math.max(0, (value - min) / span));
  const steps = marks ? Math.round(span / step) : 0;
  const active = disabled ? theme.colors.onSurfaceDisabled : theme.colors.primary;

  return (
    <View
      style={[styles.hit, disabled && styles.disabled]}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width - THUMB)}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      accessibilityValue={{ min, max, now: value }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => {
        const delta = e.nativeEvent.actionName === 'increment' ? step : -step;
        onChange(Math.min(max, Math.max(min, value + delta)));
      }}
      onStartShouldSetResponder={() => !disabled}
      onMoveShouldSetResponder={() => !disabled}
      // Dentro de um ScrollView: o arrasto é do slider até soltar.
      onResponderTerminationRequest={() => false}
      onResponderGrant={onGrant}
      onResponderMove={onMove}
    >
      <View style={[styles.track, { backgroundColor: theme.colors.surfaceVariant }]}>
        <View style={[styles.fill, { width: `${ratio * 100}%`, backgroundColor: active }]} />
      </View>
      {steps > 0 && steps <= 20
        ? Array.from({ length: steps + 1 }, (_, i) => (
            <View
              key={i}
              style={[
                styles.mark,
                {
                  left: THUMB / 2 + (i / steps) * width - 2,
                  backgroundColor: i / steps <= ratio ? theme.colors.onPrimary : theme.colors.onSurfaceVariant,
                },
              ]}
            />
          ))
        : null}
      <View
        style={[
          styles.thumb,
          { left: ratio * width, backgroundColor: active, borderColor: theme.colors.background },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  // A área de toque é bem mais alta que o trilho, para o dedo não errar.
  hit: { height: 40, justifyContent: 'center', paddingHorizontal: THUMB / 2 },
  disabled: { opacity: 0.45 },
  track: { height: TRACK, borderRadius: TRACK / 2, overflow: 'hidden', pointerEvents: 'none' },
  fill: { height: TRACK },
  mark: { position: 'absolute', width: 4, height: 4, borderRadius: 2, top: 18, pointerEvents: 'none' },
  thumb: {
    position: 'absolute',
    top: (40 - THUMB) / 2,
    width: THUMB,
    height: THUMB,
    borderRadius: THUMB / 2,
    borderWidth: 3,
    pointerEvents: 'none',
  },
});
