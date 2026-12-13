import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { DataTable, type DataTableColumn } from './data-table';
import { FilterBar } from './filter-bar';

interface SampleRow {
  id: string;
  name: string;
  department: string;
}

const COLUMNS: DataTableColumn<SampleRow>[] = [
  {
    key: 'name',
    header: 'Student',
    sortable: true,
    render: (row) => row.name,
  },
  {
    key: 'department',
    header: 'Department',
    render: (row) => row.department,
  },
];

describe('DataTable & FilterBar', () => {
  it('renders skeleton rows while loading', () => {
    const { container } = render(
      <DataTable columns={COLUMNS} data={[]} rowKey={(row) => row.id} isLoading skeletonRows={3} />,
    );

    expect(container.querySelectorAll('tbody tr')).toHaveLength(3);
  });

  it('renders empty state when data is empty and not loading', () => {
    render(
      <DataTable
        columns={COLUMNS}
        data={[]}
        rowKey={(row) => row.id}
        emptyTitle="No matching students"
        emptyDescription="Clear filters to see all enrolled students."
      />,
    );

    expect(screen.getByText('No matching students')).toBeInTheDocument();
    expect(screen.getByText('Clear filters to see all enrolled students.')).toBeInTheDocument();
  });

  it('renders error alert and invokes retry handler', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();

    render(
      <DataTable
        columns={COLUMNS}
        data={[]}
        rowKey={(row) => row.id}
        errorMessage="Request timed out"
        onRetry={onRetry}
      />,
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Request timed out');
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('triggers sort and pagination callbacks accurately', async () => {
    const user = userEvent.setup();
    const onSortChange = vi.fn();
    const onPageChange = vi.fn();

    render(
      <DataTable
        columns={COLUMNS}
        data={[{ id: '1', name: 'Aarav Sharma', department: 'CSE' }]}
        rowKey={(row) => row.id}
        sortBy="name"
        sortOrder="asc"
        onSortChange={onSortChange}
        pagination={{ page: 2, limit: 10, total: 35, totalPages: 4 }}
        onPageChange={onPageChange}
      />,
    );

    expect(screen.getByText('Aarav Sharma')).toBeInTheDocument();
    expect(screen.getByText('Page 2 of 4')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Student' }));
    expect(onSortChange).toHaveBeenCalledWith('name', 'desc');

    await user.click(screen.getByRole('button', { name: 'Next page' }));
    expect(onPageChange).toHaveBeenCalledWith(3);

    await user.click(screen.getByRole('button', { name: 'Previous page' }));
    expect(onPageChange).toHaveBeenCalledWith(1);
  });

  it('supports search input and clear filters button in FilterBar', async () => {
    const user = userEvent.setup();
    const onSearchChange = vi.fn();
    const onResetFilters = vi.fn();

    render(
      <FilterBar
        searchValue="CSE"
        onSearchChange={onSearchChange}
        hasActiveFilters
        onResetFilters={onResetFilters}
      />,
    );

    await user.type(screen.getByRole('textbox', { name: 'Search records' }), 'X');
    expect(onSearchChange).toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(onResetFilters).toHaveBeenCalledTimes(1);
  });
});
