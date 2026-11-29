import type { ReactNode } from 'react';

export interface DataTableColumn<T> {
  key: string;
  header: string;
  align?: 'left' | 'right';
  className?: string;
  render: (row: T) => ReactNode;
}

export interface DataTableProps<T> {
  columns: Array<DataTableColumn<T>>;
  rows: T[];
  rowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  emptyState?: ReactNode;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  onRowClick,
  emptyState,
}: DataTableProps<T>) {
  if (rows.length === 0 && emptyState) {
    return <>{emptyState}</>;
  }

  return (
    <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] overflow-hidden shadow-[0_1px_2px_rgba(36,38,43,0.04)]">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED]/65 dark:bg-[#16181C]/60 text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
              {columns.map((col) => (
                <th
                  key={col.key}
                  className={`py-3.5 px-5 ${col.align === 'right' ? 'text-right' : 'text-left'} ${col.className || ''}`}
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E7E5DF] dark:divide-white/10 text-[0.9375rem]">
            {rows.map((row) => (
              <tr
                key={rowKey(row)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={`${
                  onRowClick
                    ? 'cursor-pointer hover:bg-[#F6F3ED]/65 dark:hover:bg-white/[0.03] studio-transition'
                    : ''
                }`}
              >
                {columns.map((col) => (
                  <td
                    key={col.key}
                    className={`py-4 px-5 ${col.align === 'right' ? 'text-right' : 'text-left'} ${col.className || ''}`}
                  >
                    {col.render(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
