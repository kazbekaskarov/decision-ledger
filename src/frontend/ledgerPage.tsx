import React, { useCallback, useEffect, useState } from 'react';
import ForgeReconciler, {
  Badge,
  Box,
  Button,
  ButtonGroup,
  DynamicTable,
  EmptyState,
  Heading,
  Inline,
  Link,
  Lozenge,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalTitle,
  ModalTransition,
  SectionMessage,
  Spinner,
  Stack,
  Strong,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Tag,
  TagGroup,
  Text,
  TextArea,
  Textfield,
  User,
} from '@forge/react';
import { invoke } from '@forge/bridge';

type Status = 'candidate' | 'active' | 'superseded' | 'rejected';

interface Decision {
  id: string;
  title: string;
  statement: string;
  rationale: string | null;
  status: Status;
  sourceUrl: string;
  sourceExcerpt: string;
  tags: string[];
  decidedBy: string | null;
  decidedAt: string | null;
  supersedes: string | null;
}

interface Conflict {
  id: string;
  targetId: string;
  targetUrl: string;
  explanation: string;
}

interface Detail {
  decision: Decision;
  history: Decision[];
  openConflicts: Conflict[];
}

const TABS: Array<{ label: string; status: Status[] }> = [
  { label: 'Active', status: ['active'] },
  { label: 'Candidates', status: ['candidate'] },
  { label: 'Superseded & rejected', status: ['superseded', 'rejected'] },
];
const PAGE_FETCH = 100;
const ROWS_PER_PAGE = 10;
const SEARCH_DEBOUNCE_MS = 300;

const day = (iso: string | null) => (iso ? iso.slice(0, 10) : '—');
const message = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

const STATUS_APPEARANCE: Record<Status, 'success' | 'new' | 'moved' | 'removed'> = {
  active: 'success',
  candidate: 'new',
  superseded: 'moved',
  rejected: 'removed',
};

const HEAD = {
  cells: [
    { key: 'title', content: 'Decision', isSortable: true },
    { key: 'by', content: 'Decided by' },
    { key: 'date', content: 'Date', isSortable: true },
    { key: 'source', content: 'Source' },
    { key: 'tags', content: 'Tags' },
  ],
};

const DecisionTable = ({ items, onOpen }: { items: Decision[]; onOpen: (id: string) => void }) => (
  <DynamicTable
    head={HEAD}
    rowsPerPage={ROWS_PER_PAGE}
    emptyView={<Text>No decisions here yet.</Text>}
    rows={items.map((d) => ({
      key: d.id,
      cells: [
        { key: d.title, content: <Button appearance="subtle" onClick={() => onOpen(d.id)}>{d.title}</Button> },
        { key: 'by', content: d.decidedBy ? <User accountId={d.decidedBy} /> : <Text>—</Text> },
        { key: d.decidedAt ?? '', content: <Text>{day(d.decidedAt)}</Text> },
        { key: 'source', content: <Link href={d.sourceUrl} openNewTab>Open source</Link> },
        { key: 'tags', content: <TagGroup>{d.tags.map((t) => <Tag key={t} text={t} />)}</TagGroup> },
      ],
    }))}
  />
);

const HistoryChain = ({ history, currentId }: { history: Decision[]; currentId: string }) => (
  <Stack space="space.050">
    {history.map((h) => (
      <Inline key={h.id} space="space.100" alignBlock="center">
        <Lozenge appearance={STATUS_APPEARANCE[h.status]}>{h.status}</Lozenge>
        <Text>
          {day(h.decidedAt)} — {h.id === currentId ? <Strong>{h.statement}</Strong> : h.statement}
        </Text>
      </Inline>
    ))}
  </Stack>
);

const DetailModal = ({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) => {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    invoke('getDecision', { id })
      .then((d) => (d ? setDetail(d as Detail) : setError('You cannot view this decision.')))
      .catch((e: unknown) => setError(message(e, 'Could not load the decision')));
  }, [id]);

  const act = async (key: 'confirmDecision' | 'rejectDecision') => {
    setIsSaving(true);
    try {
      await invoke(key, { id });
      onChanged();
      onClose();
    } catch (e) {
      setError(message(e, 'Action failed'));
      setIsSaving(false);
    }
  };

  const supersede = async () => {
    if (!draft?.trim()) return;
    setIsSaving(true);
    try {
      await invoke('supersedeDecision', { id, statement: draft.trim() });
      onChanged();
      onClose();
    } catch (e) {
      setError(message(e, 'Could not supersede the decision'));
      setIsSaving(false);
    }
  };

  const d = detail?.decision;
  const replaces = d?.status === 'candidate' ? detail?.history.find((h) => h.id === d.supersedes) : undefined;
  return (
    <Modal onClose={onClose} width="large">
      <ModalHeader>
        <ModalTitle>{d?.title ?? 'Decision'}</ModalTitle>
      </ModalHeader>
      <ModalBody>
        {error && <SectionMessage appearance="error">{error}</SectionMessage>}
        {!detail && !error && <Spinner label="Loading decision" />}
        {d && detail && (
          <Stack space="space.200">
            <Inline space="space.100" alignBlock="center">
              <Lozenge appearance={STATUS_APPEARANCE[d.status]}>{d.status}</Lozenge>
              <Text>Decided {day(d.decidedAt)}</Text>
              {d.decidedBy && <User accountId={d.decidedBy} />}
            </Inline>
            {replaces && (
              <SectionMessage appearance="information" title="Proposed change">
                <Text>Confirming this replaces “{replaces.title}”, which becomes superseded.</Text>
              </SectionMessage>
            )}
            <Text>{d.statement}</Text>
            {d.rationale && <Text><Strong>Why:</Strong> {d.rationale}</Text>}
            <Box padding="space.100" backgroundColor="color.background.neutral.subtle">
              <Text>“{d.sourceExcerpt}”</Text>
            </Box>
            <Link href={d.sourceUrl} openNewTab>Open decision source</Link>
            {detail.history.length > 1 && (
              <Stack space="space.100">
                <Heading size="xsmall">History</Heading>
                <HistoryChain history={detail.history} currentId={d.id} />
              </Stack>
            )}
            {detail.openConflicts.length > 0 && (
              <SectionMessage appearance="warning" title={`${detail.openConflicts.length} open conflict(s)`}>
                <Stack space="space.050">
                  {detail.openConflicts.map((c) => (
                    <Text key={c.id}>
                      <Link href={c.targetUrl} openNewTab>{c.targetId}</Link>: {c.explanation}
                    </Text>
                  ))}
                </Stack>
              </SectionMessage>
            )}
            {draft !== null && (
              <TextArea
                placeholder="The new decision that replaces this one"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
              />
            )}
          </Stack>
        )}
      </ModalBody>
      <ModalFooter>
        <ButtonGroup>
          {d?.status === 'candidate' && (
            <Button appearance="primary" isDisabled={isSaving} onClick={() => act('confirmDecision')}>
              {replaces ? 'Confirm change' : 'Confirm decision'}
            </Button>
          )}
          {d?.status === 'candidate' && (
            <Button isDisabled={isSaving} onClick={() => act('rejectDecision')}>Not a decision</Button>
          )}
          {d?.status === 'active' && draft === null && <Button onClick={() => setDraft('')}>Supersede…</Button>}
          {draft !== null && (
            <Button appearance="primary" isDisabled={!draft.trim() || isSaving} onClick={supersede}>
              Save new decision
            </Button>
          )}
          <Button appearance="subtle" onClick={onClose}>Close</Button>
        </ButtonGroup>
      </ModalFooter>
    </Modal>
  );
};

const App = () => {
  const [tab, setTab] = useState(0);
  const [q, setQ] = useState('');
  const [items, setItems] = useState<Decision[] | null>(null);
  const [candidateCount, setCandidateCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(async (index: number, query: string) => {
    setItems(null);
    setError(null);
    try {
      const [page, candidates] = await Promise.all([
        invoke('listDecisions', { status: TABS[index].status, q: query, limit: PAGE_FETCH }),
        invoke('listDecisions', { status: ['candidate'], limit: 1 }),
      ]);
      setItems((page as { items: Decision[] }).items);
      setCandidateCount((candidates as { total: number }).total);
    } catch (e) {
      setError(message(e, 'Could not load decisions'));
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => void load(tab, q), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [load, tab, q]);

  const panel = error ? (
    <SectionMessage appearance="error" title="Decision Ledger">{error}</SectionMessage>
  ) : items === null ? (
    <Spinner label="Loading decisions" />
  ) : (
    <DecisionTable items={items} onOpen={setOpenId} />
  );

  return (
    <Stack space="space.200">
      <Text>Confirmed decisions from this project, where they came from, and what replaced them.</Text>
      {/* Uncontrolled: a controlled value round-trips through the Forge bridge and drops fast keystrokes. */}
      <Textfield placeholder="Search decisions, e.g. GraphQL" onChange={(e) => setQ(e.target.value)} />
      <Tabs id="ledger-tabs" onChange={(index) => setTab(index)}>
        <TabList>
          <Tab>Active</Tab>
          <Tab>
            <Inline space="space.050" alignBlock="center">
              <Text>Candidates</Text>
              <Badge appearance={candidateCount > 0 ? 'primary' : 'default'}>{candidateCount}</Badge>
            </Inline>
          </Tab>
          <Tab>Superseded & rejected</Tab>
        </TabList>
        {TABS.map((t) => (
          <TabPanel key={t.label}>
            <Box paddingBlock="space.200">{panel}</Box>
          </TabPanel>
        ))}
      </Tabs>
      {items !== null && items.length === 0 && tab === 0 && !q && (
        <EmptyState
          header="No confirmed decisions yet"
          description="Decisions found in issues show up under Candidates. Confirm them to build the ledger."
        />
      )}
      <ModalTransition>
        {openId && <DetailModal id={openId} onClose={() => setOpenId(null)} onChanged={() => void load(tab, q)} />}
      </ModalTransition>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
