// Monitor page: alerts, suggested fixes and outage drills.
import Tabs from '../../components/Tabs';
import PageChrome from '../../components/PageChrome';
import { Alerts } from './Alerts';
import { SuggestedFixes } from './SuggestedFixes';
import { OutageDrills } from './OutageDrills';

export default function Monitor() {
  return (
    <PageChrome
      active="Monitor"
      eyebrow="Monitor"
      title="Keep your calls healthy."
      tagline="Set an alert threshold, get suggested fixes for failures that keep recurring, and rehearse outages to watch the backup provider take over."
    >
      <Tabs
        tabs={[
          { id: 'sla',     label: 'Alerts',            render: () => <Alerts /> },
          { id: 'healing', label: 'Suggested fixes',   render: () => <SuggestedFixes /> },
          { id: 'queue',   label: 'Outage drills',  render: () => <OutageDrills /> },
        ]}
      />
    </PageChrome>
  );
}
