// Accuracy page: how far the diagnosis can be trusted.
import Tabs from '../../components/Tabs';
import PageChrome from '../../components/PageChrome';
import { Calibration } from './Calibration';
import { CostAtScale } from './CostAtScale';
import { MadeUpAnswers } from './MadeUpAnswers';

export default function Accuracy() {
  return (
    <PageChrome
      active="Accuracy"
      eyebrow="Accuracy"
      title="How much can you trust the diagnosis?"
      tagline="See how often CallAutopsy names the right failure, what failures would cost you at scale, and how often the AI reply makes things up."
    >
      <Tabs
        tabs={[
          { id: 'calibration',   label: 'Diagnosis accuracy',    render: () => <Calibration /> },
          { id: 'blast-radius',  label: 'Cost at scale',   render: () => <CostAtScale /> },
          { id: 'hallucination', label: 'Made-up answers',  render: () => <MadeUpAnswers /> },
        ]}
      />
    </PageChrome>
  );
}
