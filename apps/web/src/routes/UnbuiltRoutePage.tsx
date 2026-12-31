import React from 'react';
import { Construction } from 'lucide-react';
import { EmptyState } from '../components/kit/index.js';

export interface UnbuiltRoutePageProps {
  title: string;
  description: string;
}

export const UnbuiltRoutePage: React.FC<UnbuiltRoutePageProps> = ({ title, description }) => {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="font-display text-xl font-bold text-[var(--text-primary)]">{title}</h1>
      <EmptyState
        icon={<Construction className="h-7 w-7" />}
        title="Not built yet"
        description={description}
      />
    </div>
  );
};
