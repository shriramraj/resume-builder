/** A filled-in resume used by the "Load sample" button, so the app is explorable before you import anything. */
export const SAMPLE_RESUME = {
  basics: {
    name: 'Priya Raman',
    headline: 'Senior Backend Engineer',
    email: 'priya.raman@example.com',
    phone: '(512) 555-0134',
    location: 'Austin, TX',
    website: 'priyaraman.dev',
    linkedin: 'linkedin.com/in/priyaraman',
    github: 'github.com/priyaraman',
    summary:
      'Backend engineer with eight years building payment and data infrastructure at scale. Led the migration of a monolithic billing service to event-driven microservices handling 40M transactions a month. Comfortable owning a system end to end, from schema design through on-call.',
  },
  experience: [
    {
      role: 'Senior Backend Engineer',
      company: 'Northwind Payments',
      location: 'Austin, TX',
      start: 'Mar 2021',
      end: '',
      current: true,
      highlights: [
        'Led the migration of the billing monolith to six event-driven services, cutting p99 checkout latency from 1.8s to 340ms.',
        'Designed an idempotent ledger write path that eliminated double-charge incidents, down from 12 per quarter to zero over 18 months.',
        'Mentored four engineers through promotion; ran the backend hiring loop and interviewed 60+ candidates.',
        'Introduced contract testing across service boundaries, cutting integration failures in staging by 70%.',
      ],
    },
    {
      role: 'Backend Engineer',
      company: 'Cartogram Labs',
      location: 'Remote',
      start: 'Jun 2018',
      end: 'Feb 2021',
      current: false,
      highlights: [
        'Built the geospatial indexing service behind the company\'s map product, serving 8k requests per second at 99.98% availability.',
        'Cut cloud spend 35% ($420k/yr) by replacing per-request rasterization with a tiered cache.',
        'Owned the on-call rotation for three services and drove the postmortem process.',
      ],
    },
    {
      role: 'Software Engineer',
      company: 'Bluefield Analytics',
      location: 'Chicago, IL',
      start: 'Jul 2016',
      end: 'May 2018',
      current: false,
      highlights: [
        'Wrote ETL pipelines in Python and Airflow moving 2TB/day from partner APIs into Redshift.',
        'Shipped the first version of the customer-facing reporting API, still in production today.',
      ],
    },
  ],
  education: [
    {
      school: 'University of Illinois Urbana-Champaign',
      degree: 'B.S.',
      field: 'Computer Science',
      location: 'Urbana, IL',
      start: '2012',
      end: '2016',
      details: 'Graduated with honors. Teaching assistant for Distributed Systems.',
    },
  ],
  projects: [
    {
      name: 'pgqueue',
      role: 'Author and maintainer',
      link: 'github.com/priyaraman/pgqueue',
      start: '2022',
      end: '',
      highlights: [
        'A Postgres-backed job queue in Go with exactly-once delivery semantics; 2.1k stars and used in production by several small teams.',
      ],
    },
  ],
  skills: [
    { category: 'Languages', items: ['Go', 'Python', 'TypeScript', 'SQL', 'Bash'] },
    { category: 'Infrastructure', items: ['PostgreSQL', 'Kafka', 'Redis', 'Kubernetes', 'Terraform', 'AWS'] },
    { category: 'Practices', items: ['Distributed systems design', 'Observability', 'Incident response', 'Mentoring'] },
  ],
  certifications: [
    { name: 'AWS Certified Solutions Architect – Professional', issuer: 'Amazon Web Services', date: '2023' },
  ],
  awards: [
    { name: 'Engineering Excellence Award', issuer: 'Northwind Payments', date: '2023', description: 'Company-wide award for the ledger rewrite' },
  ],
};
