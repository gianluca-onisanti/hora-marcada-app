import Constants from 'expo-constants';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useState } from 'react';
import { Linking, ScrollView, StyleSheet, View } from 'react-native';
import { Button, Dialog, IconButton, List, Portal, Snackbar, Text, TextInput, useTheme } from 'react-native-paper';

import HoraNative from '../../modules/hora-native';
import { Section } from '../components/fields';
import { UNTITLED_ALARM } from '../core/agendaProjection';
import { errorMessage } from '../core/errors';
import { clock, when } from '../core/format';
import { outlook } from '../core/nextFire';
import { recurrenceOf } from '../core/recurrence';
import { type Backup, backupFileName, exportBackup, parseBackup, reanchorSounds, restoreBackup } from '../db/backup';
import { createFolder, deleteFolder, renameFolder, useAlarms, useEvents, useFolders } from '../db/repository';
import type { Folder } from '../db/schema';
import { applyNativeChanges, syncEngine } from '../engine/engine';
import { healthItems, useSystemChecks } from '../hooks/useSystemHealth';
import { palette } from '../theme';

/** Fabricantes conhecidos por matar apps em segundo plano além do que o Android manda. */
const AGGRESSIVE = ['xiaomi', 'redmi', 'poco', 'huawei', 'honor', 'oppo', 'realme', 'vivo', 'oneplus', 'samsung', 'meizu', 'asus'];

export default function SettingsScreen() {
  const [message, setMessage] = useState<string | null>(null);

  return (
    <>
      <ScrollView contentContainerStyle={styles.content}>
        <Diagnostics onMessage={setMessage} />
        <CrossCheck />
        <BackupSection onMessage={setMessage} />
        <Folders />
        <About />
      </ScrollView>
      <Snackbar visible={message !== null} onDismiss={() => setMessage(null)} duration={5000}>
        {message ?? ''}
      </Snackbar>
    </>
  );
}

// ---------------------------------------------------------------- diagnóstico

function Diagnostics({ onMessage }: { onMessage: (m: string) => void }) {
  const theme = useTheme();
  const [checks, refresh] = useSystemChecks();

  if (!HoraNative.canRing || !checks) {
    return (
      <Section title="O despertador vai tocar?">
        <Text>Este build do app não tem o motor de alarme. Instale o APK mais recente.</Text>
      </Section>
    );
  }

  const items = healthItems(checks);
  const aggressive = AGGRESSIVE.some((m) => checks.manufacturer.toLowerCase().includes(m));
  const next = checks.systemNextAlarmAt ? new Date(checks.systemNextAlarmAt) : null;

  return (
    <Section title="O despertador vai tocar?">
      {items.map((item) => (
        <List.Item
          key={item.kind}
          title={item.title}
          description={item.ok ? undefined : item.consequence}
          descriptionNumberOfLines={4}
          style={styles.flush}
          left={(props) => (
            <List.Icon
              {...props}
              icon={item.ok ? 'check-circle' : item.critical ? 'error' : 'warning-amber'}
              color={item.ok ? palette.mint : item.critical ? theme.colors.error : palette.amber}
            />
          )}
          right={() =>
            item.ok ? null : (
              <Button compact onPress={() => HoraNative.openSetting(item.kind)}>
                {item.fix}
              </Button>
            )
          }
        />
      ))}

      {aggressive ? (
        <View style={[styles.note, { backgroundColor: theme.colors.surfaceVariant }]}>
          <Text variant="bodySmall">
            Aparelhos {checks.manufacturer} costumam ter uma economia de bateria própria, além da do Android, que fecha
            apps em segundo plano. Libere o Hora Marcada para iniciar sozinho e rodar em segundo plano.
          </Text>
          <Button compact style={styles.left} onPress={() => Linking.openURL('https://dontkillmyapp.com/')}>
            Como fazer neste aparelho
          </Button>
        </View>
      ) : null}

      <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
        {next
          ? `Próximo despertador do aparelho: ${when(next)}${checks.systemNextAlarmIsOurs ? ' (deste app)' : ' (de outro app)'}.`
          : 'Nenhum despertador agendado no aparelho.'}
      </Text>

      <View style={styles.row}>
        <Button
          mode="contained-tonal"
          icon="alarm"
          onPress={() => {
            const at = HoraNative.testAlarm(10);
            onMessage(`O teste toca às ${clock(new Date(at))}. Bloqueie a tela para ver a tela cheia.`);
          }}
        >
          Testar em 10 s
        </Button>
        <Button icon="refresh" onPress={refresh}>
          Conferir de novo
        </Button>
      </View>
    </Section>
  );
}

/**
 * O app calcula o próximo toque duas vezes: no JS, para desenhar, e no Kotlin, para
 * agendar. Se as duas contas divergirem, a lista mostra um horário e o aparelho toca
 * em outro — o pior tipo de erro, porque parece certo até a hora.
 */
function CrossCheck() {
  const theme = useTheme();
  const alarms = useAlarms();
  const [result, setResult] = useState<{ ok: number; diverging: string[] } | null>(null);

  if (!HoraNative.canRing) return null;

  const run = () => {
    applyNativeChanges();
    const native = new Map(syncEngine().map((r) => [r.alarmId, r.nextFireAt]));
    const now = new Date();
    let ok = 0;
    const diverging: string[] = [];
    for (const a of alarms) {
      const js = a.enabled ? (outlook(a.rings, recurrenceOf(a), now, a.skipNextFireAt).next?.at.getTime() ?? null) : null;
      const kt = native.get(a.id) ?? null;
      if (js === kt) ok++;
      else {
        const name = a.label.trim() || UNTITLED_ALARM;
        const fmt = (t: number | null) => (t ? when(new Date(t), now) : 'nunca');
        diverging.push(`${name}: app ${fmt(js)}, aparelho ${fmt(kt)}`);
      }
    }
    setResult({ ok, diverging });
  };

  return (
    <Section title="Conferência dos horários" hint="Reagenda tudo e compara a conta da tela com a do motor que toca.">
      <Button mode="outlined" icon="fact-check" style={styles.left} onPress={run}>
        Conferir agora
      </Button>
      {result ? (
        result.diverging.length === 0 ? (
          <Text style={{ color: palette.mint }}>
            Tudo bate: {result.ok} {result.ok === 1 ? 'despertador' : 'despertadores'}.
          </Text>
        ) : (
          <View>
            <Text style={{ color: theme.colors.error }}>Divergências:</Text>
            {result.diverging.map((d) => (
              <Text key={d} variant="bodySmall">
                {d}
              </Text>
            ))}
          </View>
        )
      ) : null}
    </Section>
  );
}

// ---------------------------------------------------------------------- backup

function BackupSection({ onMessage }: { onMessage: (m: string) => void }) {
  const alarms = useAlarms();
  const events = useEvents();
  const [pending, setPending] = useState<Backup | null>(null);

  const json = () => JSON.stringify(exportBackup(), null, 2);

  const share = async () => {
    try {
      const file = new File(Paths.cache, backupFileName());
      file.create({ overwrite: true });
      file.write(json());
      await Sharing.shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: 'Salvar o backup' });
    } catch (e) {
      onMessage(errorMessage(e));
    }
  };

  const saveToFolder = async () => {
    try {
      const dir = await Directory.pickDirectoryAsync();
      const file = dir.createFile(backupFileName(), 'application/json');
      file.write(json());
      onMessage('Backup salvo na pasta escolhida.');
    } catch (e) {
      const text = errorMessage(e);
      if (!/cancel/i.test(text)) onMessage(text);
    }
  };

  const pick = async () => {
    try {
      const picked = await File.pickFileAsync({ mimeTypes: '*/*' });
      if (picked.canceled) return;
      setPending(parseBackup(await picked.result.text()));
    } catch (e) {
      onMessage(errorMessage(e));
    }
  };

  const restore = async () => {
    const backup = pending;
    setPending(null);
    if (!backup) return;
    try {
      const library = await HoraNative.listLibrary();
      const fixed = reanchorSounds(backup, library);
      restoreBackup(fixed.backup);
      syncEngine();
      const notes = [
        fixed.reanchored ? `${fixed.reanchored} som(ns) reencontrado(s) pelo nome` : null,
        fixed.missing ? `${fixed.missing} som(ns) não achado(s): vão tocar o som padrão` : null,
      ].filter(Boolean);
      onMessage(['Backup restaurado.', ...notes].join(' '));
    } catch (e) {
      onMessage(errorMessage(e));
    }
  };

  return (
    <Section
      title="Backup"
      hint="Pastas, eventos e despertadores num arquivo JSON. Os sons ficam em Music/HoraMarcada e se copiam à parte."
    >
      <Text variant="bodySmall">
        Hoje: {alarms.length} {alarms.length === 1 ? 'despertador' : 'despertadores'}, {events.length}{' '}
        {events.length === 1 ? 'evento' : 'eventos'}.
      </Text>
      <View style={styles.row}>
        <Button mode="contained-tonal" icon="share" onPress={share}>
          Exportar
        </Button>
        <Button icon="folder" onPress={saveToFolder}>
          Salvar numa pasta
        </Button>
      </View>
      <Button icon="restore" style={styles.left} onPress={pick}>
        Restaurar de um arquivo
      </Button>

      <Portal>
        <Dialog visible={pending !== null} onDismiss={() => setPending(null)}>
          <Dialog.Title>Restaurar o backup?</Dialog.Title>
          <Dialog.Content>
            <Text>
              {pending
                ? `Backup de ${new Date(pending.exportedAt).toLocaleDateString('pt-BR')}: ${pending.alarms.length} despertador(es) e ${pending.events.length} evento(s). `
                : ''}
              Tudo o que existe hoje no app é substituído.
            </Text>
          </Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setPending(null)}>Cancelar</Button>
            <Button onPress={restore}>Restaurar</Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
    </Section>
  );
}

// ---------------------------------------------------------------------- pastas

function Folders() {
  const folders = useFolders();
  const alarms = useAlarms();
  const events = useEvents();
  const [editing, setEditing] = useState<Folder | 'new' | null>(null);
  const [name, setName] = useState('');
  const [deleting, setDeleting] = useState<Folder | null>(null);

  const open = (f: Folder | 'new') => {
    setEditing(f);
    setName(f === 'new' ? '' : f.name);
  };

  return (
    <Section title="Pastas" hint="Só organizam a lista de despertadores; apagar uma pasta não apaga o que está nela.">
      {folders.map((f) => {
        // O despertador de um evento conta como o evento, não duas vezes.
        const alarmCount = alarms.filter((a) => a.eventId === null && a.folderId === f.id).length;
        const eventCount = events.filter((e) => e.folderId === f.id).length;
        return (
          <List.Item
            key={f.id}
            title={f.name}
            description={folderContents(alarmCount, eventCount)}
            style={styles.flush}
            left={(props) => <List.Icon {...props} icon="folder" />}
            right={() => (
              <View style={styles.row}>
                <IconButton icon="edit" accessibilityLabel="Renomear" onPress={() => open(f)} />
                <IconButton icon="delete-outline" accessibilityLabel="Apagar" onPress={() => setDeleting(f)} />
              </View>
            )}
          />
        );
      })}
      <Button icon="create-new-folder" style={styles.left} onPress={() => open('new')}>
        Nova pasta
      </Button>

      <Portal>
        <Dialog visible={editing !== null} onDismiss={() => setEditing(null)}>
          <Dialog.Title>{editing === 'new' ? 'Nova pasta' : 'Renomear pasta'}</Dialog.Title>
          <Dialog.Content>
            <TextInput mode="outlined" value={name} onChangeText={setName} autoFocus />
          </Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setEditing(null)}>Cancelar</Button>
            <Button
              disabled={!name.trim()}
              onPress={() => {
                if (editing === 'new') createFolder(name);
                else if (editing) renameFolder(editing.id, name);
                setEditing(null);
              }}
            >
              Salvar
            </Button>
          </Dialog.Actions>
        </Dialog>
        <Dialog visible={deleting !== null} onDismiss={() => setDeleting(null)}>
          <Dialog.Title>Apagar “{deleting?.name}”?</Dialog.Title>
          <Dialog.Content>
            <Text>Os despertadores e eventos dela vão para “Sem pasta”.</Text>
          </Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setDeleting(null)}>Cancelar</Button>
            <Button
              onPress={() => {
                if (deleting) deleteFolder(deleting.id);
                setDeleting(null);
              }}
            >
              Apagar
            </Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
    </Section>
  );
}

function About() {
  const theme = useTheme();
  const version = Constants.expoConfig?.version ?? '?';
  return (
    <Section title="Sobre">
      <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
        Hora Marcada {version} · motor nativo: {HoraNative.canRing ? 'presente' : 'ausente'}
      </Text>
    </Section>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 24, paddingBottom: 48 },
  flush: { paddingHorizontal: 0 },
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  left: { alignSelf: 'flex-start' },
  note: { borderRadius: 12, padding: 12, gap: 4 },
});

function folderContents(alarms: number, events: number): string {
  const parts = [
    alarms > 0 ? `${alarms} ${alarms === 1 ? 'despertador' : 'despertadores'}` : null,
    events > 0 ? `${events} ${events === 1 ? 'evento' : 'eventos'}` : null,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : 'Vazia';
}
