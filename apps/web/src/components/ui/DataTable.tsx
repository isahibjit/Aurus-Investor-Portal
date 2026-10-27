import React, { useState } from 'react';
import {
  ColumnDef,
  flexRender,
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  SortingState,
  useReactTable,
} from '@tanstack/react-table';
import { 
  ChevronLeft, 
  ChevronRight, 
  MoreHorizontal,
  ArrowUpDown
} from 'lucide-react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { Button } from './Button';
import { Card } from './Card';
import { cn } from '../../lib/utils';

interface DataTableProps<TData, TValue> {
  columns: ColumnDef<TData, TValue>[];
  data: TData[];
  loading?: boolean;
  onRowClick?: (item: TData) => void;
  // Kept for backward compatibility if needed, but actions are better as columns
  actions?: {
     label: string;
     icon?: React.ReactNode;
     onClick: (item: TData) => void;
     destructive?: boolean;
  }[];
  variant?: 'default' | 'professional';
  emptyMessage?: string;
}

export function DataTable<TData, TValue>({
  columns,
  data,
  loading,
  onRowClick,
  actions,
  variant = 'default',
  emptyMessage = 'No matching records found',
}: DataTableProps<TData, TValue>) {
  const [sorting, setSorting] = useState<SortingState>([]);
  const isProfessional = variant === 'professional';

  // If actions are provided, append an actions column dynamically
  const tableColumns = React.useMemo(() => {
    if (!actions || actions.length === 0) return columns;

    const actionColumn: ColumnDef<TData, TValue> = {
      id: 'actions',
      cell: ({ row }) => {
        const item = row.original;
        return (
          <div className="text-right" onClick={(e) => e.stopPropagation()}>
             <DropdownMenu.Root>
               <DropdownMenu.Trigger asChild>
                 <Button
                   variant="ghost"
                   size="icon"
                   className={cn(
                     "h-8 w-8 text-text-secondary hover:text-text-primary",
                     isProfessional && "rounded-md border border-transparent hover:border-border hover:bg-surface-muted/60"
                   )}
                 >
                   <MoreHorizontal size={16} />
                 </Button>
               </DropdownMenu.Trigger>
               
               <DropdownMenu.Portal>
                 <DropdownMenu.Content className="z-[200] min-w-[160px] bg-surface rounded-lg border border-border p-1 animate-in fade-in zoom-in-95 duration-200 shadow-md">
                   {actions.map((action, actionIdx) => (
                     <DropdownMenu.Item 
                       key={actionIdx}
                       onClick={() => action.onClick(item)}
                       className={cn(
                         "flex items-center gap-2 px-3 py-2 rounded-md text-sm outline-none cursor-pointer transition-colors",
                         action.destructive 
                          ? "text-danger hover:bg-danger/10" 
                          : "text-text-primary hover:bg-surface-muted"
                       )}
                     >
                       {action.icon && <span className="opacity-70 icon-sm">{action.icon}</span>}
                       {action.label}
                     </DropdownMenu.Item>
                   ))}
                 </DropdownMenu.Content>
               </DropdownMenu.Portal>
             </DropdownMenu.Root>
          </div>
        );
      },
    };
    return [...columns, actionColumn];
  }, [columns, actions, isProfessional]);

  const table = useReactTable({
    data,
    columns: tableColumns,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    onSortingChange: setSorting,
    getSortedRowModel: getSortedRowModel(),
    state: {
      sorting,
    },
  });

  return (
    <Card
      className={cn(
        "overflow-hidden border-border bg-surface",
        isProfessional && "shadow-sm"
      )}
    >
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            {table.getHeaderGroups().map((headerGroup) => (
              <tr
                key={headerGroup.id}
                className={cn(
                  "border-b border-border bg-surface-muted/50",
                  isProfessional && "bg-surface-muted/35"
                )}
              >
                {headerGroup.headers.map((header) => {
                  return (
                    <th
                      key={header.id}
                      className={cn(
                        "px-6 py-4 text-xs font-semibold text-text-secondary uppercase tracking-wider",
                        isProfessional && "py-3.5 text-[11px] normal-case tracking-wide"
                      )}
                    >
                      {header.isPlaceholder
                        ? null
                        : flexRender(
                            header.column.columnDef.header,
                            header.getContext()
                          )}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody className={cn("divide-y divide-border", isProfessional && "bg-surface")}>
            {loading ? (
              Array.from({ length: 5 }).map((_, i) => (
                 <tr key={i} className="animate-pulse">
                   {tableColumns.map((_, j) => (
                     <td key={j} className={cn("px-6 py-4", isProfessional && "py-5")}>
                       <div className={cn("h-4 bg-surface-muted rounded w-3/4", isProfessional && "h-3.5")} />
                     </td>
                   ))}
                 </tr>
               ))
            ) : table.getRowModel().rows?.length ? (
              table.getRowModel().rows.map((row) => (
                <tr
                  key={row.id}
                  data-state={row.getIsSelected() && "selected"}
                  onClick={() => onRowClick?.(row.original)}
                  className={cn(
                    "group transition-colors hover:bg-surface-muted/30",
                    isProfessional && "hover:bg-primary/5",
                    onRowClick && "cursor-pointer"
                  )}
                >
                  {row.getVisibleCells().map((cell) => (
                    <td
                      key={cell.id}
                      className={cn(
                        "px-6 py-4 text-sm font-medium text-text-primary",
                        isProfessional && "font-normal align-middle"
                      )}
                    >
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  ))}
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={tableColumns.length} className="px-6 py-12 text-center">
                   <p className="text-sm text-text-secondary italic">{emptyMessage}</p>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div
        className={cn(
          "px-6 py-4 border-t border-border flex items-center justify-between bg-surface-muted/20",
          isProfessional && "py-3.5 bg-surface"
        )}
      >
         <p className={cn("text-xs text-text-secondary font-medium", isProfessional && "font-normal")}>
             Showing {table.getFilteredRowModel().rows.length} entries
         </p>
         <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => table.previousPage()}
              disabled={!table.getCanPreviousPage()}
              className="h-8 px-3 gap-1"
            >
              <ChevronLeft size={14} /> Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => table.nextPage()}
              disabled={!table.getCanNextPage()}
              className="h-8 px-3 gap-1"
            >
              Next <ChevronRight size={14} />
            </Button>
         </div>
      </div>
    </Card>
  );
}
