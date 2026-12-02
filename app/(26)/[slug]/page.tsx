import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Section26 from '@/components/Croquetas26/Section26';
import config from '@/lib/croquetas26/sections.json';

type Section = (typeof config.sections)[number] & { kind?: string; href?: string };

const pageSections = (config.sections as Section[]).filter((s) => !s.kind);

// Solo existen las secciones definidas en sections.json
export const dynamicParams = false;

export function generateStaticParams() {
  return pageSections.map((s) => ({ slug: s.slug }));
}

export function generateMetadata({ params }: { params: { slug: string } }): Metadata {
  const section = pageSections.find((s) => s.slug === params.slug);
  return section ? { title: `${section.title} · Croquetas 26`, description: section.subtitle } : {};
}

export default function SectionPage({ params }: { params: { slug: string } }) {
  if (!pageSections.some((s) => s.slug === params.slug)) notFound();
  return <Section26 slug={params.slug} />;
}
