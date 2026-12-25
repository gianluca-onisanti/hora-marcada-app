import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, PermissionsAndroid, Platform, StyleSheet, View } from 'react-native';
import {
  Button,
  Card,
  Dialog,
  HelperText,
  IconButton,
  List,
  Menu,
  Portal,
  ProgressBar,
  Snackbar,
  Text,
  TextInput,
  useTheme,
} from 'react-native-paper';

import HoraNative, { type DownloadEvent, type LibraryFile, type RemoteAudio } from '../../../modules/hora-native';
import { EmptyState } from '../../components/EmptyState';
import { formatClip, stripExtension } from '../../core/audio';
import { errorMessage } from '../../core/errors';
import { forgetClip, useClipLineage } from '../../db/repository';

/** Sobrevive à tela: voltar no meio de um download retoma o acompanhamento dele. */
let currentDownloadId: string | null = null;

/**
 * A biblioteca de sons: colar um link (YouTube ou arquivo direto), baixar, e daqui
 * recortar, renomear e apagar. Os arquivos moram em Music/HoraMarcada — visíveis no
 * gerenciador de arquivos, e sobrevivem à desinstalação do app.
 */
export default function AudioLibraryScreen() {
  const theme = useTheme();
  const lineage = useClipLineage();
  const [files, setFiles] = useState<LibraryFile[] | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<LibraryFile | null>(null);
  const [deleting, setDeleting] = useState<LibraryFile | null>(null);

  const reload = useCallback(() => {
    HoraNative.listLibrary()
      .then(setFiles)
      .catch(() => setFiles([]));
  }, []);

  useFocusEffect(
    useCallback(() => {
      void askForAudioPermission().then(reload);
      return () => HoraNative.previewStop();
    }, [reload]),
  );

  useEffect(() => {
    const sub = HoraNative.addListener('onPreview', (e) => {
      if (!e.playing) setPlaying(null);
    });
    return () => sub.remove();
  }, []);

  const togglePreview = (file: LibraryFile) => {
    if (playing === file.uri) {
      HoraNative.previewStop();
      setPlaying(null);
      return;
    }
    setPlaying(file.uri);
    HoraNative.previewPlay(file.uri, 0, null, false).then((ok) => {
      if (!ok) {
        setPlaying(null);
        setMessage('Não consegui tocar esse arquivo.');
      }
    });
  };

  return (
    <View style={styles.root}>
      <FlatList
        data={files ?? []}
        keyExtractor={(f) => f.uri}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <>
            <DownloadCard
              onDone={(name) => {
                setMessage(`“${name}” entrou na biblioteca.`);
                reload();
              }}
            />
            <Text variant="bodySmall" style={[styles.folder, { color: theme.colors.onSurfaceVariant }]}>
              Pasta: {HoraNative.libraryFolder()} · arquivos copiados para lá também aparecem aqui.
            </Text>
          </>
        }
        ListEmptyComponent={
          files === null ? undefined : (
            <EmptyState
              icon="library-music"
              title="Nenhum som ainda"
              body="Cole o link de um vídeo do YouTube ou de um arquivo de áudio para começar."
            />
          )
        }
        renderItem={({ item }) => {
          const clip = lineage.get(item.uri);
          const original = clip?.originalUri ? files?.find((f) => f.uri === clip.originalUri) : undefined;
          return (
            <LibraryRow
              file={item}
              playing={playing === item.uri}
              originalName={original ? stripExtension(original.name) : null}
              onPreview={() => togglePreview(item)}
              onTrim={(source) => {
                HoraNative.previewStop();
                router.push({
                  pathname: '/audio/trim',
                  params: { uri: source.uri, name: source.name, durationMs: String(source.durationMs) },
                });
              }}
              original={original ?? null}
              onRename={() => setRenaming(item)}
              onDelete={() => setDeleting(item)}
            />
          );
        }}
      />

      <RenameDialog
        file={renaming}
        onClose={() => setRenaming(null)}
        onDone={() => {
          setRenaming(null);
          reload();
        }}
        onError={setMessage}
      />

      <Portal>
        <Dialog visible={deleting !== null} onDismiss={() => setDeleting(null)}>
          <Dialog.Title>Apagar o arquivo?</Dialog.Title>
          <Dialog.Content>
            <Text>
              “{deleting ? stripExtension(deleting.name) : ''}” sai da pasta de músicas. Despertadores que usam este som
              passam a tocar o som padrão.
            </Text>
          </Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setDeleting(null)}>Cancelar</Button>
            <Button
              onPress={async () => {
                const file = deleting;
                setDeleting(null);
                if (!file) return;
                try {
                  await HoraNative.deleteAudio(file.uri);
                  forgetClip(file.uri);
                  reload();
                } catch (e) {
                  setMessage(errorMessage(e));
                }
              }}
            >
              Apagar
            </Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>

      <Snackbar visible={message !== null} onDismiss={() => setMessage(null)} duration={4000}>
        {message ?? ''}
      </Snackbar>
    </View>
  );
}

// ------------------------------------------------------------------- download

type Step =
  | { kind: 'idle' }
  | { kind: 'resolving' }
  | { kind: 'resolved'; audio: RemoteAudio }
  | { kind: 'downloading'; id: string; progress: number | null; name: string };

function DownloadCard({ onDone }: { onDone: (name: string) => void }) {
  const [url, setUrl] = useState('');
  const [name, setName] = useState('');
  const [step, setStep] = useState<Step>({ kind: 'idle' });
  const [error, setError] = useState<string | null>(null);
  const onDoneRef = useRef(onDone);
  useEffect(() => {
    onDoneRef.current = onDone;
  });
  /** O nome do arquivo sendo baixado, para a mensagem do fim. */
  const nameRef = useRef('O som');

  const handle = useCallback((e: DownloadEvent, fileName: string) => {
    if (e.state === 'succeeded') {
      currentDownloadId = null;
      setStep({ kind: 'idle' });
      setUrl('');
      setName('');
      onDoneRef.current(fileName);
    } else if (e.state === 'failed') {
      currentDownloadId = null;
      setStep({ kind: 'idle' });
      setError(e.error ?? 'O download falhou.');
    } else if (e.state === 'running' || e.state === 'queued') {
      setStep({ kind: 'downloading', id: e.id, progress: e.progress, name: fileName });
    }
  }, []);

  // Voltou para a tela no meio de um download: retoma de onde ele está.
  useEffect(() => {
    const id = currentDownloadId;
    if (!id) return;
    HoraNative.downloadStatus(id)
      .then((e) => handle(e, nameRef.current))
      .catch(() => {});
  }, [handle]);

  useEffect(() => {
    const sub = HoraNative.addListener('onDownload', (e) => {
      if (e.id === currentDownloadId) handle(e, nameRef.current);
    });
    return () => sub.remove();
  }, [handle]);

  const resolve = async () => {
    setError(null);
    setStep({ kind: 'resolving' });
    try {
      const audio = await HoraNative.resolveUrl(url);
      setName(audio.title.slice(0, 80));
      setStep({ kind: 'resolved', audio });
    } catch (e) {
      setStep({ kind: 'idle' });
      setError(errorMessage(e));
    }
  };

  const download = (audio: RemoteAudio) => {
    const clean = name.trim() || audio.title || 'audio';
    try {
      const id = HoraNative.startDownload(audio, `${clean}.${audio.extension}`);
      currentDownloadId = id;
      nameRef.current = clean;
      setStep({ kind: 'downloading', id, progress: 0, name: clean });
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <Card mode="contained" style={styles.card}>
      <Card.Title title="Baixar de um link" subtitle="YouTube ou o endereço direto de um arquivo de áudio" />
      <Card.Content style={styles.cardContent}>
        {step.kind === 'downloading' ? (
          <>
            <Text variant="bodyMedium">Baixando “{step.name}”…</Text>
            <ProgressBar progress={(step.progress ?? 0) / 100} indeterminate={!step.progress} />
            <Text variant="bodySmall">
              {step.progress ? `${step.progress}%` : 'Começando'} · pode sair desta tela, o download continua.
            </Text>
            <Button
              compact
              style={styles.left}
              onPress={() => {
                HoraNative.cancelDownload(step.id);
                currentDownloadId = null;
                setStep({ kind: 'idle' });
              }}
            >
              Cancelar
            </Button>
          </>
        ) : (
          <>
            <TextInput
              mode="outlined"
              label="Link"
              value={url}
              onChangeText={(t) => {
                setUrl(t);
                if (step.kind === 'resolved') setStep({ kind: 'idle' });
              }}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              right={url ? <TextInput.Icon icon="close" onPress={() => setUrl('')} /> : undefined}
            />
            {step.kind === 'resolved' ? (
              <>
                <Text variant="bodySmall">
                  {[
                    step.audio.durationMs > 0 ? formatClip(step.audio.durationMs) : null,
                    step.audio.extension.toUpperCase(),
                    step.audio.bitrateKbps ? `${Math.round(step.audio.bitrateKbps)} kbps` : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
                <TextInput mode="outlined" label="Nome do arquivo" value={name} onChangeText={setName} />
                <Button mode="contained" icon="download" onPress={() => download(step.audio)}>
                  Baixar
                </Button>
              </>
            ) : (
              <Button
                mode="contained-tonal"
                icon="search"
                loading={step.kind === 'resolving'}
                disabled={!url.trim() || step.kind === 'resolving'}
                onPress={resolve}
              >
                Buscar
              </Button>
            )}
          </>
        )}
        {error ? (
          <HelperText type="error" visible>
            {error}
          </HelperText>
        ) : null}
      </Card.Content>
    </Card>
  );
}

// ------------------------------------------------------------------- arquivos

function LibraryRow({
  file,
  playing,
  originalName,
  original,
  onPreview,
  onTrim,
  onRename,
  onDelete,
}: {
  file: LibraryFile;
  playing: boolean;
  originalName: string | null;
  original: LibraryFile | null;
  onPreview: () => void;
  onTrim: (source: LibraryFile) => void;
  onRename: () => void;
  onDelete: () => void;
}) {
  const [menu, setMenu] = useState(false);
  const details = [
    file.durationMs > 0 ? formatClip(file.durationMs) : null,
    formatSize(file.sizeBytes),
    originalName ? `recorte de “${originalName}”` : file.sourceTitle ? `de “${file.sourceTitle}”` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <List.Item
      title={stripExtension(file.name)}
      description={details}
      descriptionNumberOfLines={2}
      left={() => (
        <IconButton icon={playing ? 'stop-circle' : 'play-circle'} size={32} onPress={onPreview} accessibilityLabel="Ouvir" />
      )}
      right={() => (
        <Menu visible={menu} onDismiss={() => setMenu(false)} anchor={<IconButton icon="more-vert" onPress={() => setMenu(true)} />}>
          <Menu.Item
            leadingIcon="content-cut"
            title="Recortar"
            onPress={() => {
              setMenu(false);
              onTrim(file);
            }}
          />
          {original ? (
            <Menu.Item
              leadingIcon="history"
              title="Recortar de novo do original"
              onPress={() => {
                setMenu(false);
                onTrim(original);
              }}
            />
          ) : null}
          <Menu.Item
            leadingIcon="edit"
            title="Renomear"
            onPress={() => {
              setMenu(false);
              onRename();
            }}
          />
          <Menu.Item
            leadingIcon="delete-outline"
            title="Apagar"
            onPress={() => {
              setMenu(false);
              onDelete();
            }}
          />
        </Menu>
      )}
    />
  );
}

function RenameDialog({
  file,
  onClose,
  onDone,
  onError,
}: {
  file: LibraryFile | null;
  onClose: () => void;
  onDone: () => void;
  onError: (message: string) => void;
}) {
  return (
    <Portal>
      <Dialog visible={file !== null} onDismiss={onClose}>
        <Dialog.Title>Renomear</Dialog.Title>
        {file ? <RenameForm key={file.uri} file={file} onClose={onClose} onDone={onDone} onError={onError} /> : null}
      </Dialog>
    </Portal>
  );
}

/** Com `key` no arquivo: cada abertura começa do nome atual, sem efeito para copiar. */
function RenameForm({
  file,
  onClose,
  onDone,
  onError,
}: {
  file: LibraryFile;
  onClose: () => void;
  onDone: () => void;
  onError: (message: string) => void;
}) {
  const [name, setName] = useState(() => stripExtension(file.name));
  return (
    <>
      <Dialog.Content>
        <TextInput mode="outlined" value={name} onChangeText={setName} autoFocus />
        <HelperText type="info" visible>
          A extensão do arquivo continua a mesma.
        </HelperText>
      </Dialog.Content>
      <Dialog.Actions>
        <Button onPress={onClose}>Cancelar</Button>
        <Button
          disabled={!name.trim()}
          onPress={async () => {
            try {
              await HoraNative.renameAudio(file.uri, name);
              onDone();
            } catch (e) {
              onClose();
              onError(errorMessage(e));
            }
          }}
        >
          Salvar
        </Button>
      </Dialog.Actions>
    </>
  );
}

/**
 * Ler os sons que este app não gravou (copiados pelo gerenciador de arquivos, ou de
 * uma instalação anterior) exige a permissão de áudio. Os próprios aparecem sem ela.
 */
async function askForAudioPermission() {
  if (Platform.OS !== 'android') return;
  const permission =
    Number(Platform.Version) >= 33
      ? PermissionsAndroid.PERMISSIONS.READ_MEDIA_AUDIO
      : PermissionsAndroid.PERMISSIONS.READ_EXTERNAL_STORAGE;
  if (await PermissionsAndroid.check(permission)) return;
  await PermissionsAndroid.request(permission);
}

function formatSize(bytes: number): string | null {
  if (bytes <= 0) return null;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  list: { padding: 12, paddingBottom: 48 },
  card: { marginBottom: 8 },
  cardContent: { gap: 10 },
  folder: { marginHorizontal: 4, marginBottom: 8 },
  left: { alignSelf: 'flex-start' },
});
