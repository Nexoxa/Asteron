/**
 * Industry solutions catalog.
 *
 * A solution is a starting workspace, not a proprietary vertical product. It
 * names the industry, the bundled synthetic sample (when one exists), the
 * measures to inspect and the analyses that apply. Healthcare has no bundled
 * sample: a de-identified local file is required.
 */

export type IndustrySolution = {
  id: string;
  industry: string;
  title: string;
  description: string;
  sample: string | null;
  focus: string[];
  workspace: 'Statistics' | 'Explore' | 'Process' | 'What-if';
  prerequisite?: string;
};

export const INDUSTRY_SOLUTIONS: IndustrySolution[] = [
  {
    id: 'manufacturing',
    industry: 'Manufacturing',
    title: 'Production line performance',
    description: 'Work orders, shifts, yield, defects, downtime and OEE across six machines.',
    sample: 'production',
    focus: ['Yield', 'Defects', 'OEE', 'Downtime'],
    workspace: 'Process',
  },
  {
    id: 'oil-gas',
    industry: 'Oil and gas',
    title: 'Well and field performance',
    description: 'Oil, gas and water decline, energy use, well spacing and directional survey separation.',
    sample: 'energy',
    focus: ['Decline', 'Water cut', 'Energy use', 'Well spacing'],
    workspace: 'Statistics',
  },
  {
    id: 'energy',
    industry: 'Energy',
    title: 'Energy consumption and tariff',
    description: 'Consumption per well, tariff exposure, pressure and drilling effort over time.',
    sample: 'energy',
    focus: ['kWh', 'Tariff', 'Pressure', 'Drilling days'],
    workspace: 'Statistics',
  },
  {
    id: 'chemicals',
    industry: 'Chemicals',
    title: 'Process conditions and output',
    description: 'Temperature, pressure, flow, speed and viscosity against output on four machines.',
    sample: 'process',
    focus: ['Temperature', 'Pressure', 'Flow', 'Output'],
    workspace: 'Process',
  },
  {
    id: 'pharmaceuticals',
    industry: 'Pharmaceuticals',
    title: 'Assay dose response',
    description: 'Eight compounds, dose-response curves, inhibition and plate quality.',
    sample: 'assay',
    focus: ['Dose response', 'Inhibition', 'Replicates', 'Quality'],
    workspace: 'Statistics',
  },
  {
    id: 'life-sciences',
    industry: 'Life sciences',
    title: 'Experiment plate quality',
    description: 'Replicate spread, controls, dose series and plate-level quality review.',
    sample: 'assay',
    focus: ['Replicates', 'Controls', 'Dose series', 'Quality'],
    workspace: 'Statistics',
  },
  {
    id: 'healthcare',
    industry: 'Healthcare',
    title: 'De-identified service analysis',
    description: 'Analyse waits, activity and cost from a local de-identified extract.',
    sample: null,
    focus: ['Waiting time', 'Activity', 'Cost', 'Outcomes'],
    workspace: 'Statistics',
    prerequisite: 'No patient data is bundled. Load a de-identified CSV or JSON file locally; nothing is uploaded.',
  },
  {
    id: 'logistics',
    industry: 'Logistics',
    title: 'Distribution centre coverage',
    description: 'Ten centres and 108 stores with demand, delivery dates and coordinates.',
    sample: 'distribution',
    focus: ['Demand', 'Coverage', 'Delivery dates', 'Centres'],
    workspace: 'Statistics',
  },
  {
    id: 'transportation',
    industry: 'Transportation',
    title: 'Delivery network performance',
    description: 'Store demand, delivery timing and straight-line distance from distribution centres.',
    sample: 'distribution',
    focus: ['Delivery dates', 'Distance', 'Demand', 'Coverage'],
    workspace: 'Statistics',
  },
  {
    id: 'supply-chain',
    industry: 'Supply chain management',
    title: 'Demand and store supply',
    description: 'Store demand, centre allocation and delivery cadence across the network.',
    sample: 'distribution',
    focus: ['Demand', 'Allocation', 'Delivery cadence', 'Stock risk'],
    workspace: 'Statistics',
  },
  {
    id: 'financial-services',
    industry: 'Financial services',
    title: 'Client portfolio review',
    description: '820 clients, six segments, portfolio value and trade activity.',
    sample: 'banking',
    focus: ['Portfolio', 'Segments', 'Trades', 'Activity'],
    workspace: 'Statistics',
  },
  {
    id: 'retail',
    industry: 'Retail',
    title: 'Sales and margin analysis',
    description: '950 orders across regions, categories and channels with margin and discount.',
    sample: 'retail',
    focus: ['Sales', 'Margin', 'Discount', 'Regions'],
    workspace: 'Statistics',
  },
  {
    id: 'research-development',
    industry: 'Research and development',
    title: 'Experiment comparison',
    description: 'Compare compounds, doses, replicates and quality across a plate run.',
    sample: 'assay',
    focus: ['Compounds', 'Doses', 'Replicates', 'Quality'],
    workspace: 'Statistics',
  },
];

/** The healthcare entry opens the local file tab because no sample is bundled. */
export function solutionNeedsFile(solution: IndustrySolution): boolean {
  return solution.sample === null;
}
