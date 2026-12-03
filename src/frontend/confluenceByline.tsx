import React from 'react';
import ForgeReconciler from '@forge/react';
import { DecisionsView } from './decisionsView';

ForgeReconciler.render(
  <React.StrictMode>
    <DecisionsView resolverKey="getPagePanel" here="This page" />
  </React.StrictMode>,
);
