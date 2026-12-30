import type {
  QueryObserverLoadingErrorResult,
  QueryObserverLoadingResult,
  QueryObserverPendingResult,
  QueryObserverSuccessResult,
  UseMutationResult,
} from '@tanstack/react-query'
import { vi } from 'vitest'
import type { useAuth } from '../contexts/AuthContext'

export function authSession(isStaff: boolean, role: string | null = null): ReturnType<typeof useAuth> {
  return {
    user: {
      id: 1, username: 'operator', email: '', is_staff: isStaff,
      company_id: 'co1', company_name: 'Test Company', role,
    },
    tokens: { access: 'test-access', refresh: 'test-refresh' },
    isLoading: false,
    login: vi.fn(),
    logout: vi.fn(),
    refreshUser: vi.fn(),
  }
}

const queryDefaults = {
  dataUpdatedAt: 0,
  errorUpdatedAt: 0,
  failureCount: 0,
  failureReason: null,
  errorUpdateCount: 0,
  isFetched: false,
  isFetchedAfterMount: false,
  isFetching: false,
  isLoading: false,
  isInitialLoading: false,
  isLoadingError: false,
  isPaused: false,
  isPlaceholderData: false,
  isRefetchError: false,
  isRefetching: false,
  isStale: false,
  isEnabled: true,
  fetchStatus: 'idle',
} as const

export function querySuccess<T>(data: T): QueryObserverSuccessResult<T, never> {
  return {
    ...queryDefaults,
    data,
    error: null,
    isFetched: true,
    isFetchedAfterMount: true,
    isError: false,
    isPending: false,
    isSuccess: true,
    status: 'success',
    promise: Promise.resolve(data),
    refetch: vi.fn(),
  }
}

export function queryPending<T>(): QueryObserverPendingResult<T, never> {
  return {
    ...queryDefaults,
    data: undefined,
    error: null,
    isError: false,
    isPending: true,
    isSuccess: false,
    status: 'pending',
    promise: new Promise<T>(() => {}),
    refetch: vi.fn(),
  }
}

export function queryLoading<T>(): QueryObserverLoadingResult<T, never> {
  return {
    ...queryPending<T>(),
    fetchStatus: 'fetching',
    isFetching: true,
    isLoading: true,
    isInitialLoading: true,
  }
}

export function queryError<T, TError>(
  error: TError,
  refetch: QueryObserverLoadingErrorResult<T, TError>['refetch'],
): QueryObserverLoadingErrorResult<T, TError> {
  return {
    ...queryDefaults,
    data: undefined,
    error,
    failureCount: 1,
    failureReason: error,
    errorUpdateCount: 1,
    isFetched: true,
    isFetchedAfterMount: true,
    isError: true,
    isPending: false,
    isLoadingError: true,
    isSuccess: false,
    status: 'error',
    promise: new Promise<T>(() => {}),
    refetch,
  }
}

export function idleMutation<TData, TVariables, TError = Error>(
  overrides: Partial<Pick<UseMutationResult<TData, TError, TVariables>, 'mutate' | 'mutateAsync'>> = {},
): Extract<UseMutationResult<TData, TError, TVariables>, { status: 'idle' }> {
  return {
    status: 'idle',
    isIdle: true,
    isPending: false,
    isSuccess: false,
    isError: false,
    isPaused: false,
    data: undefined,
    variables: undefined,
    error: null,
    failureReason: null,
    failureCount: 0,
    submittedAt: 0,
    context: undefined,
    reset: vi.fn(),
    mutate: vi.fn(),
    mutateAsync: vi.fn(),
    ...overrides,
  }
}
