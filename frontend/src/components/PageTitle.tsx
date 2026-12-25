import React from 'react';

export const PageTitle: React.FC<{ title: string; children?: React.ReactNode; action?: React.ReactNode }> = ({ title, children, action }) => (
  <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4 pt-2 pb-2">
    <div className="max-w-2xl">
      <p className="eyebrow mb-2.5">Cyclone detection &amp; identification</p>
      <h1 className="font-serif text-[34px] sm:text-[42px] leading-[1.08] tracking-[-0.01em]">{title}</h1>
      {children && <p className="font-serif text-base text-soft mt-2.5 leading-relaxed">{children}</p>}
    </div>
    {action}
  </div>
);
