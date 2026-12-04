import React, { useCallback, useEffect, useState } from 'react';
import ForgeReconciler, {
  Box,
  Button,
  ButtonGroup,
  Heading,
  Inline,
  Label,
  Lozenge,
  SectionMessage,
  Select,
  Spinner,
  Stack,
  Text,
  Textfield,
  Toggle,
} from '@forge/react';
import { invoke } from '@forge/bridge';

interface ScanStatus {
  state: 'running' | 'done' | 'failed';
  target: string;
  at: string;
  summary: { processed: number; unchanged: number; deferred: number; created: number } | null;
  error: string | null;
}

interface Settings {
  autoScanEnabled: boolean;
  autoComment: boolean;
  dailyLlmQuota: number;
  spaceProjectMap: Record<string, string>;
  lastScan?: ScanStatus;
}

interface AdminData {
  settings: Settings;
  llmCallsToday: number;
}

interface Option {
  label: string;
  value: string;
}

const POLL_MS = 5000;
const message = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

const ScanResult = ({ scan }: { scan: ScanStatus }) => {
  if (scan.state === 'running') {
    return (
      <Inline space="space.100" alignBlock="center">
        <Spinner size="small" label="Scanning" />
        <Text>Scanning {scan.target}… started {scan.at.slice(11, 16)} UTC</Text>
      </Inline>
    );
  }
  if (scan.state === 'failed') {
    return <SectionMessage appearance="error" title={`Scan of ${scan.target} failed`}>{scan.error}</SectionMessage>;
  }
  const s = scan.summary;
  return (
    <SectionMessage appearance="success" title={`Last scan: ${scan.target}`}>
      <Text>
        {s?.processed ?? 0} processed · {s?.unchanged ?? 0} unchanged · {s?.deferred ?? 0} deferred (quota) · {s?.created ?? 0} decisions found
      </Text>
    </SectionMessage>
  );
};

const SpaceProjectMap = ({
  map,
  options,
  onSave,
}: {
  map: Record<string, string>;
  options: { projects: Option[]; spaces: Option[] };
  onSave: (map: Record<string, string>) => void;
}) => {
  const [space, setSpace] = useState<Option | null>(null);
  const [project, setProject] = useState<Option | null>(null);
  const entries = Object.entries(map);

  const add = () => {
    if (!space || !project) return;
    onSave({ ...map, [space.value]: project.value });
    setSpace(null);
    setProject(null);
  };
  const remove = (key: string) => onSave(Object.fromEntries(entries.filter(([k]) => k !== key)));

  return (
    <Stack space="space.100">
      <Text>Links a Confluence space to a Jira project. Recently edited pages in linked spaces are checked every five minutes, and pages and issues there are checked against each other first.</Text>
      {entries.map(([s, p]) => (
        <Inline key={s} space="space.100" alignBlock="center">
          <Lozenge>{s}</Lozenge>
          <Text>→</Text>
          <Lozenge appearance="inprogress">{p}</Lozenge>
          <Button appearance="subtle" onClick={() => remove(s)}>Remove</Button>
        </Inline>
      ))}
      <Inline space="space.100" alignBlock="end">
        <Box xcss={{ width: '240px' }}>
          <Select placeholder="Space" options={options.spaces} value={space} onChange={(o: Option) => setSpace(o)} />
        </Box>
        <Box xcss={{ width: '240px' }}>
          <Select placeholder="Project" options={options.projects} value={project} onChange={(o: Option) => setProject(o)} />
        </Box>
        <Button isDisabled={!space || !project} onClick={add}>Add link</Button>
      </Inline>
    </Stack>
  );
};

const App = () => {
  const [data, setData] = useState<AdminData | null>(null);
  const [options, setOptions] = useState<{ projects: Option[]; spaces: Option[] }>({ projects: [], spaces: [] });
  const [project, setProject] = useState<Option | null>(null);
  const [space, setSpace] = useState<Option | null>(null);
  const [quota, setQuota] = useState('');
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const load = useCallback(async () => {
    const d = (await invoke('getAdmin')) as AdminData;
    setData(d);
    return d;
  }, []);

  useEffect(() => {
    load()
      .then((d) => setQuota(String(d.settings.dailyLlmQuota)))
      .catch((e: unknown) => setNotice({ ok: false, text: message(e, 'Could not load settings') }));
    invoke('getAdminOptions')
      .then((o) => setOptions(o as typeof options))
      .catch((e: unknown) => setNotice({ ok: false, text: message(e, 'Could not load projects and spaces') }));
  }, [load]);

  const isScanning = data?.settings.lastScan?.state === 'running';
  useEffect(() => {
    if (!isScanning) return undefined;
    const timer = setInterval(() => void load().catch(() => undefined), POLL_MS);
    return () => clearInterval(timer);
  }, [isScanning, load]);

  const run = async (action: () => Promise<string>) => {
    setIsBusy(true);
    setNotice(null);
    try {
      setNotice({ ok: true, text: await action() });
      await load();
    } catch (e) {
      setNotice({ ok: false, text: message(e, 'Action failed') });
    } finally {
      setIsBusy(false);
    }
  };

  const save = (patch: Partial<Settings>) =>
    run(async () => {
      await invoke('updateSettings', patch);
      return 'Settings saved.';
    });

  const scan = () =>
    run(async () => {
      await invoke('startScan', { projectKey: project?.value, spaceKey: space?.value });
      return 'Scan queued. Results appear below in a minute or two.';
    });

  const loadDemo = () =>
    run(async () => {
      const r = (await invoke('loadDemoData', { projectKey: project?.value, spaceKey: space?.value })) as {
        pagesCreated: number;
        issuesCreated: number;
      };
      return `Created ${r.pagesCreated} pages and ${r.issuesCreated} issues. A scan is running; open the Decision Ledger tab of the project to review candidates.`;
    });

  if (!data) return notice ? <SectionMessage appearance="error">{notice.text}</SectionMessage> : <Spinner label="Loading settings" />;
  const s = data.settings;

  return (
    <Stack space="space.300">
      {notice && <SectionMessage appearance={notice.ok ? 'information' : 'error'}>{notice.text}</SectionMessage>}

      <Stack space="space.150">
        <Heading size="medium">Automation</Heading>
        <Inline space="space.100" alignBlock="center">
          <Toggle id="auto-scan" isChecked={s.autoScanEnabled} isDisabled={isBusy} onChange={() => save({ autoScanEnabled: !s.autoScanEnabled })} />
          <Label labelFor="auto-scan">Scan new and edited issues and pages automatically (turn off to stop all AI calls)</Label>
        </Inline>
        <Inline space="space.100" alignBlock="center">
          <Toggle id="auto-comment" isChecked={s.autoComment} isDisabled={isBusy} onChange={() => save({ autoComment: !s.autoComment })} />
          <Label labelFor="auto-comment">Post a comment on issues that contradict a decision</Label>
        </Inline>
        <Inline space="space.100" alignBlock="end">
          <Stack space="space.050">
            <Label labelFor="quota">Daily AI call limit (0–5000)</Label>
            <Textfield id="quota" type="number" value={quota} onChange={(e) => setQuota(e.target.value)} />
          </Stack>
          <Button isDisabled={isBusy || quota === String(s.dailyLlmQuota)} onClick={() => save({ dailyLlmQuota: Number(quota) })}>
            Save limit
          </Button>
          <Text>{data.llmCallsToday} AI calls used today</Text>
        </Inline>
      </Stack>

      <Stack space="space.150">
        <Heading size="medium">Scan existing content</Heading>
        <Text>Pick a project and/or a space. Up to 50 issues and pages are scanned per run; unchanged ones are skipped.</Text>
        <Inline space="space.100" alignBlock="end">
          <Box xcss={{ width: '280px' }}>
            <Select placeholder="Jira project" options={options.projects} value={project} onChange={(o: Option) => setProject(o)} />
          </Box>
          <Box xcss={{ width: '280px' }}>
            <Select placeholder="Confluence space" options={options.spaces} value={space} onChange={(o: Option) => setSpace(o)} />
          </Box>
        </Inline>
        <ButtonGroup>
          <Button appearance="primary" isDisabled={isBusy || isScanning || (!project && !space)} onClick={scan}>Scan now</Button>
          <Button isDisabled={isBusy || isScanning || !project || !space} onClick={loadDemo}>Load demo data</Button>
        </ButtonGroup>
        <Text>Load demo data creates 4 Confluence pages and 6 Jira issues in the chosen space and project, then scans them.</Text>
        {s.lastScan && <ScanResult scan={s.lastScan} />}
      </Stack>

      <Stack space="space.150">
        <Heading size="medium">Space → project links</Heading>
        <SpaceProjectMap map={s.spaceProjectMap} options={options} onSave={(map) => save({ spaceProjectMap: map })} />
      </Stack>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
