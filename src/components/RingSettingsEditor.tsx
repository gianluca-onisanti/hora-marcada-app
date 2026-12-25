import { StyleSheet, View } from 'react-native';

import { MAX_SNOOZES_RANGE, SNOOZE_MINUTES_RANGE, VOLUME_RANGE, type RingSettings } from '../core/drafts';
import { Section, ToggleTile } from './fields';
import { Slider } from './Slider';
import { SoundPicker } from './SoundPicker';

/** Som, volume, vibração e soneca: igual para despertador avulso e de evento. */
export function RingSettingsEditor({ value, onChange }: { value: RingSettings; onChange: (value: RingSettings) => void }) {
  const set = (patch: Partial<RingSettings>) => onChange({ ...value, ...patch });
  const noSnooze = value.maxSnoozes === 0;

  return (
    <>
      <Section title="Som">
        <SoundPicker value={value} onChange={set} />
      </Section>

      <Section title="Volume" value={`${value.volumePercent}%`}>
        <Slider
          {...VOLUME_RANGE}
          value={value.volumePercent}
          onChange={(volumePercent) => set({ volumePercent })}
          accessibilityLabel="Volume"
        />
        <View style={styles.tiles}>
          <ToggleTile
            label="Volume gradual"
            icon="trending-up"
            selected={value.escalateVolume}
            onPress={() => set({ escalateVolume: !value.escalateVolume })}
          />
          <ToggleTile
            label="Vibrar"
            icon="vibration"
            selected={value.vibrate}
            onPress={() => set({ vibrate: !value.vibrate })}
          />
        </View>
      </Section>

      <Section title="Tempo entre sonecas" value={`${value.snoozeMinutes} min`}>
        <Slider
          {...SNOOZE_MINUTES_RANGE}
          value={value.snoozeMinutes}
          onChange={(snoozeMinutes) => set({ snoozeMinutes })}
          disabled={noSnooze}
          accessibilityLabel="Tempo entre sonecas, em minutos"
        />
      </Section>

      <Section title="Sonecas" value={noSnooze ? 'Nenhuma' : String(value.maxSnoozes)}>
        <Slider
          {...MAX_SNOOZES_RANGE}
          value={value.maxSnoozes}
          onChange={(maxSnoozes) => set({ maxSnoozes })}
          marks
          accessibilityLabel="Quantas sonecas"
        />
      </Section>
    </>
  );
}

const styles = StyleSheet.create({
  tiles: { flexDirection: 'row', gap: 12 },
});
