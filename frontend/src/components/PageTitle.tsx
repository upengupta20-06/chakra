import React from 'react';

export const PageTitle: React.FC<{ title: string; children?: React.ReactNode; action?: React.ReactNode }> = ({ title, children, action }) => (
  <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
    <div className="max-w-3xl">
      <h2 className="font-num text-2xl sm:text-[28px] font-semibold leading-tight">{title}</h2>
      {children && <p className="text-soft mt-1">{children}</p>}
    </div>
    {action}
  </div>
);
