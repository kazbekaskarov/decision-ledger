import React from 'react';
import ForgeReconciler from '@forge/react';
import { DecisionsView } from './decisionsView';

ForgeReconciler.render(
  <React.StrictMode>
    <DecisionsView resolverKey="getIssuePanel" here="This issue" />
  </React.StrictMode>,
);
