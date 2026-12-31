import { keepPreviousData, useQuery, type UseQueryOptions } from '@tanstack/react-query';
import type {
  AccountDto, AdvisorConversationDto, AdvisorStatusDto, BudgetDto, CategoryDto, ContributionDto, IncomeSourceDto, InsightDto, MonthlyReportDto, NotificationDto, ObligationDto, OverviewDto, Paginated,
  ProfileDto, PurchasePlanDto, RecurringExpenseDto, ReportDto, SavingsGoalDto, SessionDto, SimulationDto, TransactionDto, UserDto, WishlistItemDto,
} from '@finora/contracts';
import { api } from './api';

/** The path doubles as the query key, so a request and its cache entry can never disagree. */
const useApi = <T>(path: string, options: Partial<UseQueryOptions<T>> = {}) => useQuery<T>({ queryKey: path.split(/[/?]/).filter(Boolean), queryFn: () => api.get<T>(path), ...options });
const search = (params: Record<string, string | number | undefined>) => new URLSearchParams(Object.entries(params).flatMap(([k, v]) => (v === undefined || v === '' ? [] : [[k, String(v)]]))).toString();

export const useMe = () => useApi<UserDto>('/users/me', { staleTime: 60_000 });
export const useProfile = () => useApi<ProfileDto>('/financial-profile');
export const useOverview = () => useApi<OverviewDto>('/financial-overview');
export const useAccounts = () => useApi<AccountDto[]>('/accounts');
export const useCategories = () => useApi<CategoryDto[]>('/categories');
export const useIncome = () => useApi<IncomeSourceDto[]>('/income');
export const useTransactions = (params: Record<string, string | number | undefined>) => useApi<Paginated<TransactionDto>>(`/transactions?${search(params)}`, { placeholderData: keepPreviousData });
export const useRecurring = () => useApi<RecurringExpenseDto[]>('/recurring-expenses');
export const useObligations = (status: string) => useApi<ObligationDto[]>(`/obligations?status=${status}`);
export const useBudget = (month: string) => useApi<BudgetDto>(`/budgets?month=${month}`, { placeholderData: keepPreviousData });
export const useWishlist = (view: string) => useApi<WishlistItemDto[]>(`/wishlist?view=${view}`, { placeholderData: keepPreviousData });
export const usePlan = () => useApi<{ plan: PurchasePlanDto | null }>('/purchase-plans/current');
export const useGoals = () => useApi<SavingsGoalDto[]>('/savings-goals');
export const useContributions = (id: string, enabled: boolean) => useApi<ContributionDto[]>(`/savings-goals/${id}/contributions`, { enabled });
export const useSimulations = () => useApi<SimulationDto[]>('/simulations');
export const useInsights = () => useApi<InsightDto[]>('/insights');
export const useNotifications = () => useApi<Paginated<NotificationDto> & { unread: number }>('/notifications?pageSize=15', { refetchInterval: 5 * 60_000 });
export const useReport = (from: string, to: string) => useApi<ReportDto>(`/reports?${search({ from, to })}`, { placeholderData: keepPreviousData, enabled: Boolean(from && to && from <= to) });
export const useMonthlyReport = (month: string) => useApi<MonthlyReportDto>(`/reports/monthly?month=${month}`, { placeholderData: keepPreviousData });
export const useSessions = () => useApi<SessionDto[]>('/auth/sessions');
export const useAdvisorStatus = () => useApi<AdvisorStatusDto>('/ai-advisor/status');
export const useConversations = () => useApi<AdvisorConversationDto[]>('/ai-advisor/conversations');
export const useConversation = (id: string | null) => useApi<AdvisorConversationDto>(`/ai-advisor/conversations/${id}`, { enabled: id !== null });
