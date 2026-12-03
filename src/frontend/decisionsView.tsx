import React, { useCallback, useEffect, useState } from 'react';
import {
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
}

interface Candidate extends Decision {
  replacesTitle: string | null;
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
  candidates: Candidate[];
  recorded: Decision[];
}

type Action = 'dismissConflict' | 'acceptConflictAsChange' | 'confirmDecision' | 'rejectDecision';
type OnAction = (action: Action, id: string) => void;

const day = (iso: string | null) => (iso ? iso.slice(0, 10) : 'unknown date');

const ConflictCard = ({ conflict, here, onAction }: { conflict: PanelConflict; here: string; onAction: OnAction }) => (
  <SectionMessage appearance="warning" title={`Possible conflict with “${conflict.decision.title}”`}>
    <Stack space="space.100">
      <Text>
        <Strong>Decision</Strong> ({day(conflict.decision.decidedAt)}): “{conflict.decision.sourceExcerpt}”
      </Text>
      <Text>
        <Strong>{here}</Strong>: “{conflict.targetExcerpt}”
      </Text>
      <Text>{conflict.explanation}</Text>
      {conflict.people.length > 0 && <Text>People to loop in: {conflict.people.map((p) => p.displayName).join(', ')}</Text>}
      <Link href={conflict.decision.sourceUrl} openNewTab>
        Open decision source
      </Link>
      <ButtonGroup>
        <Button onClick={() => onAction('dismissConflict', conflict.id)}>Not a conflict</Button>
        <Button onClick={() => onAction('acceptConflictAsChange', conflict.id)}>Accept as change</Button>
      </ButtonGroup>
    </Stack>
  </SectionMessage>
);

const CandidateCard = ({ decision, onAction }: { decision: Candidate; onAction: OnAction }) => (
  <Box padding="space.150" backgroundColor="color.background.neutral.subtle">
    <Stack space="space.100">
      <Inline space="space.100" alignBlock="center">
        <Lozenge appearance="new">{decision.replacesTitle ? 'Proposed change' : 'Candidate'}</Lozenge>
        <Strong>{decision.title}</Strong>
      </Inline>
      <Text>{decision.statement}</Text>
      {decision.replacesTitle && <Text>Would replace: “{decision.replacesTitle}”</Text>}
      <Text>Found in: “{decision.sourceExcerpt}”</Text>
      {decision.rationale && <Text>Why: {decision.rationale}</Text>}
      <ButtonGroup>
        <Button appearance="primary" onClick={() => onAction('confirmDecision', decision.id)}>
          {decision.replacesTitle ? 'Confirm change' : 'Confirm decision'}
        </Button>
        <Button onClick={() => onAction('rejectDecision', decision.id)}>Not a decision</Button>
      </ButtonGroup>
    </Stack>
  </Box>
);

const RecordedList = ({ decisions }: { decisions: Decision[] }) => (
  <Stack space="space.050">
    <Heading size="xsmall">Decisions recorded here</Heading>
    {decisions.map((d) => (
      <Inline key={d.id} space="space.100" alignBlock="center">
        <Lozenge appearance="success">active</Lozenge>
        <Text>{d.title}</Text>
      </Inline>
    ))}
  </Stack>
);

/**
 * Conflicts, candidates and recorded decisions for one issue or page.
 * `resolverKey` is getIssuePanel or getPagePanel; `here` labels the current item in conflict cards.
 */
export const DecisionsView = ({ resolverKey, here }: { resolverKey: 'getIssuePanel' | 'getPagePanel'; here: string }) => {
  const [data, setData] = useState<PanelData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setError(null);
      setData((await invoke(resolverKey)) as PanelData);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load decisions');
    }
  }, [resolverKey]);

  useEffect(() => {
    void load();
  }, [load]);

  const onAction: OnAction = async (action, id) => {
    setIsBusy(true);
    try {
      await invoke(action, { id });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Action failed');
    } finally {
      setIsBusy(false);
    }
  };

  if (error) return <SectionMessage appearance="error" title="Decision Ledger">{error}</SectionMessage>;
  if (!data || isBusy) return <Spinner label="Loading decisions" />;
  if (data.conflicts.length === 0 && data.candidates.length === 0 && data.recorded.length === 0) {
    return <EmptyState header="No decisions or conflicts here yet." />;
  }

  return (
    <Stack space="space.200">
      {data.conflicts.map((c) => (
        <ConflictCard key={c.id} conflict={c} here={here} onAction={onAction} />
      ))}
      {data.candidates.length > 0 && <Heading size="small">Found here — please review</Heading>}
      {data.candidates.map((d) => (
        <CandidateCard key={d.id} decision={d} onAction={onAction} />
      ))}
      {data.recorded.length > 0 && <RecordedList decisions={data.recorded} />}
    </Stack>
  );
};
