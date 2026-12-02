import React, { useCallback, useEffect, useState } from 'react';
import ForgeReconciler, {
  Box,
  Button,
  ButtonGroup,
  EmptyState,
  Heading,
  Inline,
  Link,
  Lozenge,
  SectionMessage,
  Spinner,
  Stack,
  Strong,
  Text,
} from '@forge/react';
import { invoke } from '@forge/bridge';

interface Decision {
  id: string;
  title: string;
  statement: string;
  rationale: string | null;
  sourceUrl: string;
  sourceExcerpt: string;
  decidedAt: string | null;
  confidence: number | null;
}

interface PanelConflict {
  id: string;
  explanation: string;
  targetExcerpt: string;
  decision: Decision;
  people: Array<{ accountId: string; displayName: string }>;
}

interface PanelData {
  conflicts: PanelConflict[];
  candidates: Decision[];
}

const day = (iso: string | null) => (iso ? iso.slice(0, 10) : 'unknown date');

const ConflictCard = ({ conflict, onAction }: { conflict: PanelConflict; onAction: (key: string, id: string) => void }) => (
  <SectionMessage appearance="warning" title={`Possible conflict with “${conflict.decision.title}”`}>
    <Stack space="space.100">
      <Text>
        <Strong>Decision</Strong> ({day(conflict.decision.decidedAt)}): “{conflict.decision.sourceExcerpt}”
      </Text>
      <Text>
        <Strong>This issue</Strong>: “{conflict.targetExcerpt}”
      </Text>
      <Text>{conflict.explanation}</Text>
      {conflict.people.length > 0 && (
        <Text>People to loop in: {conflict.people.map((p) => p.displayName).join(', ')}</Text>
      )}
      <Inline space="space.100" alignBlock="center">
        <Link href={conflict.decision.sourceUrl} openNewTab>
          Open decision source
        </Link>
      </Inline>
      <ButtonGroup>
        <Button onClick={() => onAction('dismissConflict', conflict.id)}>Not a conflict</Button>
        <Button onClick={() => onAction('acceptConflictAsChange', conflict.id)}>Accept as change</Button>
      </ButtonGroup>
    </Stack>
  </SectionMessage>
);

const CandidateCard = ({ decision, onAction }: { decision: Decision; onAction: (key: string, id: string) => void }) => (
  <Box padding="space.150" backgroundColor="color.background.neutral.subtle">
    <Stack space="space.100">
      <Inline space="space.100" alignBlock="center">
        <Lozenge appearance="new">Candidate</Lozenge>
        <Strong>{decision.title}</Strong>
      </Inline>
      <Text>{decision.statement}</Text>
      <Text>Found in: “{decision.sourceExcerpt}”</Text>
      {decision.rationale && <Text>Why: {decision.rationale}</Text>}
      <ButtonGroup>
        <Button appearance="primary" onClick={() => onAction('confirmDecision', decision.id)}>
          Confirm decision
        </Button>
        <Button onClick={() => onAction('rejectDecision', decision.id)}>Not a decision</Button>
      </ButtonGroup>
    </Stack>
  </Box>
);

const App = () => {
  const [data, setData] = useState<PanelData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setError(null);
      setData((await invoke('getIssuePanel')) as PanelData);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load decisions');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const onAction = async (key: string, id: string) => {
    setBusy(true);
    try {
      await invoke(key, { id });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Action failed');
    } finally {
      setBusy(false);
    }
  };

  if (error) return <SectionMessage appearance="error" title="Decision Ledger">{error}</SectionMessage>;
  if (!data || busy) return <Spinner label="Loading decisions" />;
  if (data.conflicts.length === 0 && data.candidates.length === 0) {
    return <EmptyState header="No decisions or conflicts for this issue." />;
  }

  return (
    <Stack space="space.200">
      {data.conflicts.map((c) => (
        <ConflictCard key={c.id} conflict={c} onAction={onAction} />
      ))}
      {data.candidates.length > 0 && <Heading size="small">Decisions found in this issue</Heading>}
      {data.candidates.map((d) => (
        <CandidateCard key={d.id} decision={d} onAction={onAction} />
      ))}
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
