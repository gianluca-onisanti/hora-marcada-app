import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { type GestureResponderEvent, ScrollView, StyleSheet, View } from 'react-native';
import { ActivityIndicator, Button, HelperText, IconButton, Text, TextInput, useTheme } from 'react-native-paper';
import Svg, { Line, Rect } from 'react-native-svg';

import HoraNative from '../../../modules/hora-native';
import { Section } from '../../components/fields';
import { type Clip, clipName, formatClip, initialClip, moveHandle, stripExtension } from '../../core/audio';
import { errorMessage } from '../../core/errors';
import { recordClip, useClipLineage } from '../../db/repository';

const BUCKETS = 160;
const WAVE_HEIGHT = 128;
const STEPS = [-1000, -100, 100, 1000] as const;

/**
 * Recorta um trecho de um som da biblioteca para virar toque. A onda desenhada é o que
 * deixa achar onde a batida entra sem tentativa e erro; o ajuste fino de 100 ms e a
 * pré-escuta em loop acertam o resto. O original nunca é alterado: o corte é um
 * arquivo novo.
 */
export default function TrimScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ uri: string; name: string; durationMs: string }>();
  const uri = params.uri;
  const sourceName = params.name ?? 'audio';
  const durationMs = Math.max(0, Number(params.durationMs) || 0);
  const lineage = useClipLineage();

  const [peaks, setPeaks] = useState<number[] | null>(null);
  const [clip, setClip] = useState<Clip>(() => initialClip(durationMs));
  /** `null` enquanto a pessoa não escreve o dela: o nome acompanha o trecho. */
  const [customName, setCustomName] = useState<string | null>(null);
  const name = customName ?? clipName(sourceName, clip);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [width, setWidth] = useState(0);
  const dragging = useRef<'start' | 'end' | null>(null);

  useEffect(() => {
    HoraNative.waveform(uri, BUCKETS)
      .then(setPeaks)
      .catch(() => setPeaks([]));
    const sub = HoraNative.addListener('onPreview', (e) => {
      setPlaying(e.playing);
      setPosition(e.playing ? (e.positionMs ?? null) : null);
    });
    return () => {
      sub.remove();
      HoraNative.previewStop();
    };
  }, [uri]);

  const update = (next: Clip) => {
    setClip(next);
    // Ouvindo em loop: o trecho novo passa a valer na hora.
    if (playing) void HoraNative.previewPlay(uri, next.startMs, next.endMs, true);
  };

  const msAt = (x: number) => (width > 0 ? (Math.min(Math.max(x, 0), width) / width) * durationMs : 0);
  const xAt = (ms: number) => (durationMs > 0 ? (ms / durationMs) * width : 0);

  const onTouch = (e: GestureResponderEvent, begin: boolean) => {
    const ms = msAt(e.nativeEvent.locationX);
    if (begin) {
      // Pega a alça mais perto de onde o dedo encostou.
      dragging.current = Math.abs(ms - clip.startMs) <= Math.abs(ms - clip.endMs) ? 'start' : 'end';
    }
    if (dragging.current) setClip((c) => moveHandle(c, dragging.current!, ms, durationMs));
  };

  const togglePlay = async () => {
    if (playing) {
      HoraNative.previewStop();
      return;
    }
    const ok = await HoraNative.previewPlay(uri, clip.startMs, clip.endMs, true);
    if (!ok) setError('Não consegui tocar esse arquivo.');
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    HoraNative.previewStop();
    try {
      const created = await HoraNative.trim(uri, clip.startMs, clip.endMs, name.trim() || clipName(sourceName, clip));
      recordClip({
        uri: created.uri,
        originalUri: uri,
        sourceUrl: lineage.get(uri)?.sourceUrl ?? null,
        startMs: clip.startMs,
        endMs: clip.endMs,
      });
      router.back();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const bars = useMemo(() => {
    if (!peaks || peaks.length === 0 || width === 0) return null;
    const step = width / peaks.length;
    return peaks.map((p, i) => {
      const h = Math.max(2, p * (WAVE_HEIGHT - 8));
      const mid = (i + 0.5) * step;
      const inside = durationMs > 0 && (mid / width) * durationMs >= clip.startMs && (mid / width) * durationMs <= clip.endMs;
      return (
        <Rect
          key={i}
          x={i * step + step * 0.15}
          y={(WAVE_HEIGHT - h) / 2}
          width={Math.max(1, step * 0.7)}
          height={h}
          rx={1}
          fill={inside ? theme.colors.primary : theme.colors.outlineVariant}
        />
      );
    });
  }, [peaks, width, clip, durationMs, theme]);

  if (durationMs <= 0) {
    return (
      <View style={styles.center}>
        <Text variant="bodyLarge">O Android não informou a duração deste arquivo, então não dá para recortá-lo.</Text>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text variant="titleMedium" numberOfLines={2}>
        {stripExtension(sourceName)}
      </Text>
      <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
        Arraste perto de uma das bordas para mover o começo ou o fim do trecho.
      </Text>

      <View
        style={[styles.wave, { backgroundColor: theme.colors.surfaceVariant }]}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(e) => onTouch(e, true)}
        onResponderMove={(e) => onTouch(e, false)}
        onResponderRelease={() => {
          dragging.current = null;
          if (playing) void HoraNative.previewPlay(uri, clip.startMs, clip.endMs, true);
        }}
      >
        {peaks === null ? (
          <ActivityIndicator style={styles.waveLoading} />
        ) : (
          <Svg width={width} height={WAVE_HEIGHT} pointerEvents="none">
            {bars}
            {peaks.length === 0 ? (
              <Rect x={xAt(clip.startMs)} y={WAVE_HEIGHT / 2 - 2} width={xAt(clip.endMs) - xAt(clip.startMs)} height={4} fill={theme.colors.primary} />
            ) : null}
            <Line x1={xAt(clip.startMs)} x2={xAt(clip.startMs)} y1={0} y2={WAVE_HEIGHT} stroke={theme.colors.tertiary} strokeWidth={3} />
            <Line x1={xAt(clip.endMs)} x2={xAt(clip.endMs)} y1={0} y2={WAVE_HEIGHT} stroke={theme.colors.tertiary} strokeWidth={3} />
            {position !== null ? (
              <Line x1={xAt(position)} x2={xAt(position)} y1={0} y2={WAVE_HEIGHT} stroke={theme.colors.onSurface} strokeWidth={1.5} />
            ) : null}
          </Svg>
        )}
      </View>
      {peaks?.length === 0 ? (
        <HelperText type="info" visible>
          Não consegui desenhar a onda deste arquivo; as alças e o ajuste fino continuam funcionando.
        </HelperText>
      ) : null}

      <Fine label="Começo" value={clip.startMs} onStep={(d) => update(moveHandle(clip, 'start', clip.startMs + d, durationMs))} />
      <Fine label="Fim" value={clip.endMs} onStep={(d) => update(moveHandle(clip, 'end', clip.endMs + d, durationMs))} />

      <Text variant="bodyMedium" style={styles.length}>
        Trecho de {formatClip(clip.endMs - clip.startMs, true)} de {formatClip(durationMs)}
      </Text>

      <Button mode="contained-tonal" icon={playing ? 'stop' : 'repeat'} onPress={togglePlay}>
        {playing ? 'Parar' : 'Ouvir o trecho em loop'}
      </Button>

      <Section title="Nome do recorte">
        <TextInput
          mode="outlined"
          value={name}
          onChangeText={setCustomName}
        />
      </Section>

      {error ? (
        <HelperText type="error" visible>
          {error}
        </HelperText>
      ) : null}

      <Button mode="contained" icon="content-cut" loading={saving} disabled={saving} onPress={save}>
        Salvar recorte
      </Button>
      <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
        O original fica intacto; o recorte vira um arquivo novo na biblioteca.
      </Text>
    </ScrollView>
  );
}

function Fine({ label, value, onStep }: { label: string; value: number; onStep: (deltaMs: number) => void }) {
  return (
    <View style={styles.fine}>
      <Text variant="labelLarge" style={styles.fineLabel}>
        {label}
      </Text>
      <Text variant="titleMedium" style={styles.fineValue}>
        {formatClip(value, true)}
      </Text>
      <View style={styles.fineButtons}>
        {STEPS.map((d) => (
          <IconButton
            key={d}
            mode="outlined"
            size={18}
            icon={d < 0 ? (d === -1000 ? 'fast-rewind' : 'chevron-left') : d === 1000 ? 'fast-forward' : 'chevron-right'}
            accessibilityLabel={`${d > 0 ? '+' : '−'}${Math.abs(d) === 1000 ? '1 s' : '100 ms'}`}
            onPress={() => onStep(d)}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12, paddingBottom: 48 },
  center: { flex: 1, padding: 24, justifyContent: 'center' },
  wave: { height: WAVE_HEIGHT, borderRadius: 12, overflow: 'hidden', justifyContent: 'center' },
  waveLoading: { alignSelf: 'center' },
  fine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  fineLabel: { width: 56 },
  fineValue: { width: 72, fontVariant: ['tabular-nums'] },
  fineButtons: { flexDirection: 'row', flex: 1, justifyContent: 'flex-end' },
  length: { textAlign: 'center' },
});
