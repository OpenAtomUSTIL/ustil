<script setup lang="ts">
/* 独立设置中心（/settings）：左侧身份卡 + 图标分区导航，右侧结构化双主题设置面板 */

import { computed, defineAsyncComponent, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { describeError, isForbidden } from '@/api/error'
import { aiApi, articlesApi, authApi, issuesApi, resourcesApi, usersApi } from '@/api/request'
import type { AiModelMode, AiQuotaSnapshot, AiUsageView, AiUserConfig, PinnedItem, UserProfile } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { useNotificationsStore } from '@/stores/notifications'
import { useToastStore } from '@/stores/toast'
import { formatDate, roleLabel } from '@/utils/format'
import {
  INVITE_CODE_MAX,
  NICKNAME_MAX,
  PASSWORD_MAX,
  PASSWORD_MIN,
  README_MAX,
  SOCIALS_MAX,
} from '@/utils/limits'
import {
  getVisibleSettingsTabs,
  resolveSettingsTab,
  validateIdentifierBind,
  validatePasswordChange,
  validateProfileForm,
  validateUsernameHandle,
  type SettingsTabKey,
} from '@/utils/settings-validation'
import { resolvedTheme, themeMode } from '@/utils/theme'
import { AVATAR_EXTENSIONS } from '@/utils/upload'
import AppAvatar from '@/components/AppAvatar.vue'
import AuthCaptcha from '@/components/AuthCaptcha.vue'
import EmailVerification from '@/components/EmailVerification.vue'
import EmptyState from '@/components/EmptyState.vue'
import FileUploader from '@/components/FileUploader.vue'
import LoadingState from '@/components/LoadingState.vue'
import PageHeader from '@/components/layout/PageHeader.vue'
import TagInput from '@/components/TagInput.vue'
import ThemeModeSwitch from '@/components/ThemeModeSwitch.vue'

const MarkdownEditor = defineAsyncComponent(() => import('@/components/MarkdownEditor.vue'))

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const notifications = useNotificationsStore()
const toast = useToastStore()

const profile = ref<UserProfile | null>(null)
const loading = ref(true)
const loadError = ref('')

const visibleTabs = computed(() => getVisibleSettingsTabs(auth.role))
const activeTab = ref<SettingsTabKey>('profile')

const ROLE_DESC: Record<string, string> = {
  ADMIN: '社区最高管理权限',
  WHEEL: '社区运营与内容治理权限',
  ALUMNI: '历届校友，可发布文章、布置作业与分享资料',
  MEMBER: '正式学习成员，可发帖、提交作业、投稿资料与使用 AI',
  VISITOR: '临时访客，可浏览社区内容，持邀请码可转正为学习成员',
}

// —— Tab 1：个人资料与主页 ——
const editUsername = ref('')
const usernameError = ref('')
const savingUsername = ref(false)

const editNickname = ref('')
const editBio = ref('')
const editCompany = ref('')
const editLocation = ref('')
const editLink = ref('')
const editSocials = ref<string[]>(['', '', '', ''])
const editSkillTags = ref<string[]>([])
const editReadme = ref('')
const editPinned = ref<{ type: PinnedItem['type']; id: string; title: string }[]>([])
const pinType = ref<PinnedItem['type']>('ARTICLE')
const pinPickId = ref('')
const pinOptions = ref<{ id: string; title: string }[]>([])
const pinOptionsLoading = ref(false)
const savingProfile = ref(false)
const profileError = ref('')

// —— Tab 2：账号与安全 ——
const currentPassword = ref('')
const newPassword = ref('')
const newPassword2 = ref('')
const showPwMap = ref({ cur: false, next: false, confirm: false })
const passwordEmailCode = ref('')
const sendingPwEmailCode = ref(false)
const pwCaptchaId = ref('')
const pwCaptchaCode = ref('')
const pwCaptchaRef = ref<InstanceType<typeof AuthCaptcha> | null>(null)
const passwordError = ref('')
const savingPassword = ref(false)
const passwordOpen = ref(true)
const identifierOpen = ref(true)

const identifierType = ref<'email' | 'phone'>('email')
const identifierValue = ref('')
const identifierPassword = ref('')
const identifierEmailCode = ref('')
const sendingIdEmailCode = ref(false)
const idCaptchaId = ref('')
const idCaptchaCode = ref('')
const idCaptchaRef = ref<InstanceType<typeof AuthCaptcha> | null>(null)
const identifierError = ref('')
const savingIdentifier = ref(false)

const inviteCode = ref('')
const redeemCaptchaId = ref('')
const redeemCaptchaCode = ref('')
const redeemCaptchaRef = ref<InstanceType<typeof AuthCaptcha> | null>(null)
const redeemError = ref('')
const savingRedeem = ref(false)
const inviteSectionOpen = ref(false)

// —— Tab 3：通知偏好 ——
const emailNoticeEnabled = ref(false)
const prefsLoading = ref(false)
const prefsSaving = ref(false)
const prefsReady = ref(false)
const prefsError = ref('')

// —— Tab 5：AI 助手设置（MEMBER+ 可见，VISITOR 隐藏） ——
const aiConfig = ref<AiUserConfig | null>(null)
const aiQuota = ref<AiQuotaSnapshot | null>(null)
const aiUsage = ref<AiUsageView | null>(null)
const aiLoading = ref(false)
const aiSaving = ref(false)
const aiTesting = ref(false)
const aiClearingHistory = ref(false)
const confirmClearKey = ref(false)
const confirmClearHistory = ref(false)
const aiError = ref('')
const aiTestMessage = ref('')
const aiMode = ref<AiModelMode>('general')
const aiEnabled = ref(false)
const aiProvider = ref('openai_compat')
const aiBaseUrl = ref('')
const aiApiKey = ref('')
const showAiKey = ref(false)
const aiModel = ref('')
const aiTemperature = ref(0.7)
const aiMaxTokens = ref(1024)

const addablePinOptions = computed(() =>
  pinOptions.value.filter((o) => !editPinned.value.some((p) => p.type === pinType.value && p.id === o.id)),
)

const usernameChanged = computed(
  () => Boolean(profile.value) && editUsername.value.trim() !== (profile.value?.username ?? ''),
)

const profileDirty = computed(() => {
  const p = profile.value
  if (!p) return false
  const curSocials = editSocials.value.map((s) => s.trim()).filter(Boolean)
  const origSocials = (p.socials ?? []).map((s) => s.trim()).filter(Boolean)
  const curPins = editPinned.value.map((x) => `${x.type}:${x.id}`).join(',')
  const origPins = (p.pinnedItems ?? []).map((x) => `${x.type}:${x.id}`).join(',')
  const curTags = editSkillTags.value.map((t) => t.trim()).filter(Boolean).join(',')
  const origTags = (p.skillTags ?? []).map((t) => t.trim()).filter(Boolean).join(',')
  return (
    editNickname.value.trim() !== p.nickname ||
    editBio.value.trim() !== (p.bio ?? '') ||
    editCompany.value.trim() !== (p.company ?? '') ||
    editLocation.value.trim() !== (p.location ?? '') ||
    editLink.value.trim() !== (p.link ?? '') ||
    editReadme.value.trim() !== (p.profileReadme ?? '') ||
    curSocials.join(',') !== origSocials.join(',') ||
    curTags !== origTags ||
    curPins !== origPins
  )
})

const passwordChecks = computed(() => {
  const v = newPassword.value
  const lenOk = v.length >= PASSWORD_MIN && v.length <= PASSWORD_MAX
  const upper = /[A-Z]/.test(v)
  const lower = /[a-z]/.test(v)
  const digit = /[0-9]/.test(v)
  const symbol = /[^A-Za-z0-9]/.test(v)
  const kinds = Number(upper) + Number(lower) + Number(digit) + Number(symbol)
  const confirmMatch = v.length > 0 && v === newPassword2.value
  return { lenOk, kinds, kindsOk: kinds >= 2, confirmMatch }
})

const generalCallPct = computed(() => {
  if (!aiQuota.value || aiQuota.value.dailyCallLimit <= 0) return 0
  return Math.min(100, Math.round((aiQuota.value.dailyCallUsed / aiQuota.value.dailyCallLimit) * 100))
})

const generalTokenPct = computed(() => {
  if (!aiQuota.value || aiQuota.value.dailyTokenLimit <= 0) return 0
  return Math.min(100, Math.round((aiQuota.value.dailyTokenUsed / aiQuota.value.dailyTokenLimit) * 100))
})

const personalCallPct = computed(() => {
  if (!aiQuota.value || aiQuota.value.personalDailyCallLimit <= 0) return 0
  return Math.min(100, Math.round((aiQuota.value.personalDailyCallUsed / aiQuota.value.personalDailyCallLimit) * 100))
})

function tabIconPath(key: SettingsTabKey): string {
  switch (key) {
    case 'profile':
      return 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 1 1 14 0'
    case 'account':
      return 'M12 3l7 3v5.5c0 4.4-3 8.2-7 9.5-4-1.3-7-5.1-7-9.5V6l7-3Z'
    case 'notifications':
      return 'M12 3a6 6 0 0 0-6 6v3.6l-1.5 2.9a.8.8 0 0 0 .7 1.2h13.6a.8.8 0 0 0 .7-1.2L18 12.6V9a6 6 0 0 0-6-6Zm-2.2 16a2.3 2.3 0 0 0 4.4 0'
    case 'appearance':
      return 'M12 3a9 9 0 1 0 0 18 7 7 0 0 0 0-14H9a2 2 0 0 1 0-4h3Z M7.5 12.5h.01 M9.5 8.5h.01 M14.5 8.5h.01'
    case 'ai':
      return 'M12 3.5 13.8 9l5.7 1.8-5.7 1.8L12 18l-1.8-5.4L4.5 10.8 10.2 9 12 3.5Z'
  }
}

function pinTypeLabel(type: PinnedItem['type']): string {
  return type === 'ARTICLE' ? '文章' : type === 'ISSUE' ? '讨论' : '资料'
}

function setTab(tab: SettingsTabKey): void {
  const resolved = resolveSettingsTab(tab, auth.role)
  activeTab.value = resolved
  void router.replace({ name: 'settings', query: { ...route.query, tab: resolved } })
  if (resolved === 'notifications' && !prefsReady.value) {
    void loadNotificationPrefs()
  } else if (resolved === 'ai' && !aiConfig.value && auth.canUseAi) {
    void loadAiSection()
  }
}

function syncTabFromRoute(): void {
  const resolved = resolveSettingsTab(route.query.tab, auth.role)
  activeTab.value = resolved
  if (route.query.tab === 'ai' && resolved !== 'ai') {
    void router.replace({ name: 'settings', query: { tab: 'profile' } })
  }
  if (resolved === 'ai' && !aiConfig.value && auth.canUseAi) {
    void loadAiSection()
  }
  if (route.query.section === 'invite' && auth.role === 'VISITOR') {
    inviteSectionOpen.value = true
    identifierOpen.value = false
    activeTab.value = 'account'
    void nextTick(() => document.getElementById('settings-invite')?.focus())
  }
}

function hydrateProfileForm(data: UserProfile): void {
  editUsername.value = data.username
  editNickname.value = data.nickname
  editBio.value = data.bio ?? ''
  editCompany.value = data.company ?? ''
  editLocation.value = data.location ?? ''
  editLink.value = data.link ?? ''
  const socials = data.socials ?? []
  editSocials.value = [0, 1, 2, 3].map((i) => socials[i] ?? '')
  editSkillTags.value = [...(data.skillTags ?? [])]
  editReadme.value = data.profileReadme ?? ''
  editPinned.value = (data.pinnedItems ?? []).map((p) => ({ type: p.type, id: p.id, title: p.title }))
  profileError.value = ''
}

async function loadPinOptions(): Promise<void> {
  const ownerId = auth.user?.id
  if (!ownerId) return
  pinOptionsLoading.value = true
  pinPickId.value = ''
  try {
    if (pinType.value === 'ARTICLE') {
      const result = await articlesApi.list({ authorId: ownerId, page: 1, pageSize: 50 })
      pinOptions.value = result.items.map((i) => ({ id: i.id, title: i.title }))
    } else if (pinType.value === 'ISSUE') {
      const result = await issuesApi.list({ authorId: ownerId, page: 1, pageSize: 50 })
      pinOptions.value = result.items.map((i) => ({ id: i.id, title: i.title }))
    } else {
      const result = await resourcesApi.list({ creatorId: ownerId, page: 1, pageSize: 50 })
      pinOptions.value = result.items.map((i) => ({ id: i.id, title: i.title }))
    }
  } catch {
    pinOptions.value = []
  } finally {
    pinOptionsLoading.value = false
  }
}

async function load(): Promise<void> {
  loading.value = true
  loadError.value = ''
  try {
    await auth.ensureReady()
    const username = auth.user?.username
    if (!username) {
      loadError.value = '请先登录'
      return
    }
    profile.value = await usersApi.getProfile(username)
    hydrateProfileForm(profile.value)
    syncTabFromRoute()
    void loadPinOptions()
    void loadNotificationPrefs()
  } catch (err) {
    if (isForbidden(err)) {
      void router.push({ name: 'forbidden' })
      return
    }
    loadError.value = describeError(err)
  } finally {
    loading.value = false
  }
}

async function uploadAvatar(file: File, onProgress: (percent: number) => void): Promise<void> {
  const updated = await usersApi.uploadAvatar(file, onProgress)
  auth.setUser(updated)
  if (profile.value) {
    profile.value = { ...profile.value, avatarUrl: updated.avatarUrl }
  }
  toast.show('头像已更新')
}

async function saveUsername(): Promise<void> {
  if (savingUsername.value) return
  usernameError.value = ''
  const problem = validateUsernameHandle(editUsername.value)
  if (problem) {
    usernameError.value = problem
    return
  }
  savingUsername.value = true
  try {
    const updated = await usersApi.updateUsername({ username: editUsername.value.trim() })
    auth.setUser(updated)
    if (profile.value) {
      profile.value = { ...profile.value, username: updated.username }
    }
    editUsername.value = updated.username
    toast.show('用户名已更新')
  } catch (err) {
    usernameError.value = describeError(err)
  } finally {
    savingUsername.value = false
  }
}

async function saveProfile(): Promise<void> {
  if (savingProfile.value) return
  profileError.value = ''
  const problem = validateProfileForm({
    nickname: editNickname.value,
    company: editCompany.value,
    location: editLocation.value,
    link: editLink.value,
    socials: editSocials.value,
    skillTags: editSkillTags.value,
    readme: editReadme.value,
    pinnedCount: editPinned.value.length,
  })
  if (problem) {
    profileError.value = problem
    return
  }
  savingProfile.value = true
  try {
    const updated = await usersApi.updateMe({ nickname: editNickname.value.trim() })
    auth.setUser(updated)
    await usersApi.updateProfilePage({
      bio: editBio.value.trim() || null,
      profileReadme: editReadme.value.trim() || null,
      pinnedItems: editPinned.value.map((p) => ({ type: p.type, id: p.id })),
      company: editCompany.value.trim() || null,
      location: editLocation.value.trim() || null,
      link: editLink.value.trim() || null,
      socials: editSocials.value.map((s) => s.trim()).filter((s) => s.length > 0),
      skillTags: editSkillTags.value.map((t) => t.trim()).filter((t) => t.length > 0),
    })
    toast.show('个人主页资料已更新')
    await load()
  } catch (err) {
    profileError.value = describeError(err)
  } finally {
    savingProfile.value = false
  }
}

function addPin(): void {
  const option = pinOptions.value.find((o) => o.id === pinPickId.value)
  if (!option || editPinned.value.length >= 6) return
  editPinned.value.push({ type: pinType.value, id: option.id, title: option.title })
  pinPickId.value = ''
}

function removePin(index: number): void {
  editPinned.value.splice(index, 1)
}

function movePin(index: number, delta: number): void {
  const target = index + delta
  if (target < 0 || target >= editPinned.value.length) return
  const list = [...editPinned.value]
  const tmp = list[index]
  list[index] = list[target]
  list[target] = tmp
  editPinned.value = list
}

async function changePassword(): Promise<void> {
  if (savingPassword.value || sendingPwEmailCode.value) return
  passwordError.value = ''
  const problem = validatePasswordChange({
    currentPassword: currentPassword.value,
    newPassword: newPassword.value,
    newPasswordConfirm: newPassword2.value,
    emailCode: passwordEmailCode.value,
    hasEmail: Boolean(auth.user?.email),
    captchaId: pwCaptchaId.value,
    captchaCode: pwCaptchaCode.value,
  })
  if (problem) {
    passwordError.value = problem
    return
  }
  savingPassword.value = true
  try {
    await authApi.changePassword({
      currentPassword: currentPassword.value,
      newPassword: newPassword.value,
      captchaId: pwCaptchaId.value,
      captchaCode: pwCaptchaCode.value,
      emailCode: passwordEmailCode.value,
    })
    toast.show('密码已修改，请重新登录')
    auth.clear()
    await router.push({ name: 'login' })
  } catch (err) {
    passwordError.value = describeError(err)
    pwCaptchaCode.value = ''
    void pwCaptchaRef.value?.refresh()
  } finally {
    savingPassword.value = false
  }
}

async function bindIdentifier(): Promise<void> {
  if (savingIdentifier.value || sendingIdEmailCode.value) return
  identifierError.value = ''
  const problem = validateIdentifierBind({
    type: identifierType.value,
    value: identifierValue.value,
    password: identifierPassword.value,
    emailCode: identifierEmailCode.value,
    captchaId: idCaptchaId.value,
    captchaCode: idCaptchaCode.value,
  })
  if (problem) {
    identifierError.value = problem
    return
  }
  savingIdentifier.value = true
  try {
    const updated = await usersApi.updateIdentifier({
      type: identifierType.value,
      value: identifierValue.value.trim(),
      password: identifierPassword.value,
      captchaId: idCaptchaId.value,
      captchaCode: idCaptchaCode.value,
      emailCode: identifierType.value === 'email' ? identifierEmailCode.value.trim() : undefined,
    })
    auth.setUser(updated)
    if (profile.value) {
      profile.value.email = updated.email
      profile.value.phone = updated.phone
    }
    identifierValue.value = ''
    identifierPassword.value = ''
    identifierEmailCode.value = ''
    toast.show('绑定成功')
    void idCaptchaRef.value?.refresh()
  } catch (err) {
    identifierError.value = describeError(err)
    idCaptchaCode.value = ''
    void idCaptchaRef.value?.refresh()
  } finally {
    savingIdentifier.value = false
  }
}

async function redeemInvite(): Promise<void> {
  if (savingRedeem.value) return
  redeemError.value = ''
  if (!inviteCode.value.trim()) {
    redeemError.value = '请输入邀请码'
    return
  }
  if (!redeemCaptchaId.value || !redeemCaptchaCode.value.trim()) {
    redeemError.value = '请完成图形验证码校验'
    return
  }
  savingRedeem.value = true
  try {
    const updated = await authApi.redeemInviteCode({
      inviteCode: inviteCode.value.trim(),
      captchaId: redeemCaptchaId.value,
      captchaCode: redeemCaptchaCode.value,
    })
    auth.setUser(updated)
    inviteCode.value = ''
    toast.show('已转正为学习成员')
  } catch (err) {
    redeemError.value = describeError(err)
    redeemCaptchaCode.value = ''
    void redeemCaptchaRef.value?.refresh()
  } finally {
    savingRedeem.value = false
  }
}

function applyAiConfig(cfg: AiUserConfig): void {
  aiConfig.value = cfg
  aiMode.value = cfg.mode
  aiEnabled.value = cfg.enabled
  aiProvider.value = cfg.provider
  aiBaseUrl.value = cfg.baseUrl
  aiApiKey.value = ''
  aiModel.value = cfg.model
  aiTemperature.value = cfg.temperature
  aiMaxTokens.value = cfg.maxTokens
}

async function loadAiSection(): Promise<void> {
  if (!auth.canUseAi) return
  aiLoading.value = true
  aiError.value = ''
  try {
    const [cfg, quota, usage] = await Promise.all([
      usersApi.getAiConfig(),
      aiApi.quota(),
      usersApi.getAiUsage(30),
    ])
    applyAiConfig(cfg)
    aiQuota.value = quota
    aiUsage.value = usage
  } catch (err) {
    aiError.value = describeError(err)
  } finally {
    aiLoading.value = false
  }
}

function applyProviderPreset(id: string): void {
  aiProvider.value = id
  const preset = aiConfig.value?.presets.find((p) => p.id === id)
  if (!preset || id === 'openai_compat') return
  if (preset.baseUrl) aiBaseUrl.value = preset.baseUrl
  if (preset.defaultModel) aiModel.value = preset.defaultModel
}

function onProviderPresetChange(): void {
  applyProviderPreset(aiProvider.value)
}

async function saveAiConfig(): Promise<void> {
  if (aiSaving.value) return
  aiSaving.value = true
  aiError.value = ''
  aiTestMessage.value = ''
  try {
    const updated = await usersApi.updateAiConfig({
      mode: aiMode.value,
      enabled: aiEnabled.value,
      provider: aiProvider.value,
      baseUrl: aiBaseUrl.value.trim(),
      apiKey: aiApiKey.value.trim() || undefined,
      model: aiModel.value.trim(),
      temperature: aiTemperature.value,
      maxTokens: aiMaxTokens.value,
    })
    applyAiConfig(updated)
    aiQuota.value = await aiApi.quota()
    toast.show('AI 助手配置已保存')
  } catch (err) {
    aiError.value = describeError(err)
  } finally {
    aiSaving.value = false
  }
}

async function clearAiKey(): Promise<void> {
  if (!confirmClearKey.value) {
    confirmClearKey.value = true
    return
  }
  if (aiSaving.value) return
  aiSaving.value = true
  aiError.value = ''
  try {
    const updated = await usersApi.updateAiConfig({ clearApiKey: true, mode: 'general' })
    applyAiConfig(updated)
    aiQuota.value = await aiApi.quota()
    confirmClearKey.value = false
    toast.show('已清除个人模型 API Key 并切回通用模型')
  } catch (err) {
    aiError.value = describeError(err)
  } finally {
    aiSaving.value = false
  }
}

async function testAiConnection(): Promise<void> {
  if (aiTesting.value) return
  aiTesting.value = true
  aiError.value = ''
  aiTestMessage.value = ''
  try {
    const res = await usersApi.testAiConfig({
      provider: aiProvider.value,
      baseUrl: aiBaseUrl.value.trim() || undefined,
      apiKey: aiApiKey.value.trim() || undefined,
      model: aiModel.value.trim(),
    })
    aiTestMessage.value = `连通正常（模型：${res.model}，耗时 ${res.latencyMs}ms，回复：${res.replyPreview}）`
    toast.show('模型连通性测试通过')
  } catch (err) {
    aiError.value = describeError(err)
  } finally {
    aiTesting.value = false
  }
}

async function clearAiHistory(): Promise<void> {
  if (!confirmClearHistory.value) {
    confirmClearHistory.value = true
    return
  }
  if (aiClearingHistory.value) return
  aiClearingHistory.value = true
  try {
    const res = await aiApi.clearConversations()
    const [usage, quota] = await Promise.all([usersApi.getAiUsage(30), aiApi.quota()])
    aiUsage.value = usage
    aiQuota.value = quota
    confirmClearHistory.value = false
    toast.show(`已清空 ${res.deletedConversations} 条历史对话（已产生的用量与配额记录保持不变）`)
  } catch (err) {
    toast.show(describeError(err))
  } finally {
    aiClearingHistory.value = false
  }
}

async function loadNotificationPrefs(): Promise<void> {
  prefsLoading.value = true
  prefsReady.value = false
  prefsError.value = ''
  try {
    const prefs = await usersApi.getNotificationPrefs()
    emailNoticeEnabled.value = prefs.emailNoticeEnabled
    prefsReady.value = true
  } catch (err) {
    prefsError.value = describeError(err)
  } finally {
    prefsLoading.value = false
  }
}

async function saveNotificationPrefs(): Promise<void> {
  if (!prefsReady.value || prefsSaving.value) return
  const next = emailNoticeEnabled.value
  prefsSaving.value = true
  prefsError.value = ''
  try {
    const prefs = await usersApi.updateNotificationPrefs({ emailNoticeEnabled: next })
    emailNoticeEnabled.value = prefs.emailNoticeEnabled
    toast.show(prefs.emailNoticeEnabled ? '已开启邮件提醒' : '已关闭邮件提醒')
  } catch (err) {
    emailNoticeEnabled.value = !next
    prefsError.value = describeError(err)
  } finally {
    prefsSaving.value = false
  }
}

function onEmailNoticeChange(event: Event): void {
  emailNoticeEnabled.value = (event.target as HTMLInputElement).checked
  void saveNotificationPrefs()
}

watch(
  () => route.query.tab,
  () => syncTabFromRoute(),
)

watch(
  () => route.query.section,
  (sec) => {
    if (sec === 'invite' && auth.role === 'VISITOR') {
      inviteSectionOpen.value = true
      identifierOpen.value = false
      activeTab.value = 'account'
      void nextTick(() => document.getElementById('settings-invite')?.focus())
    }
  },
)

watch(identifierType, () => {
  identifierValue.value = ''
  identifierPassword.value = ''
  identifierEmailCode.value = ''
  identifierError.value = ''
  idCaptchaCode.value = ''
  void idCaptchaRef.value?.refresh()
})

watch(pinType, () => {
  void loadPinOptions()
})

onMounted(load)
</script>

<template>
  <div class="container settings-page">
    <PageHeader title="账号与设置" subtitle="管理个人主页展示、账号安全验证、通知偏好、界面主题与 AI 助手配置。">
      <template #actions>
        <RouterLink
          v-if="auth.user?.username"
          class="btn btn-secondary btn-sm"
          :to="{ name: 'user-profile', params: { id: auth.user.username } }"
        >
          查看个人主页 →
        </RouterLink>
      </template>
    </PageHeader>

    <LoadingState v-if="loading" />
    <EmptyState v-else-if="loadError" title="加载失败" :hint="loadError">
      <button class="btn btn-sm btn-secondary" type="button" @click="load">重试</button>
    </EmptyState>

    <div v-else class="settings-shell">
      <!-- 左侧粘性栏：当前身份概览卡 + 带图标分区导航 -->
      <aside class="settings-rail">
        <!-- 身份概览卡 -->
        <section v-if="auth.user" class="identity-card" aria-label="当前账号摘要">
          <div class="id-top">
            <AppAvatar
              :nickname="auth.user.nickname"
              :avatar-url="profile?.avatarUrl || auth.user.avatarUrl || ''"
              :user-id="auth.user.id"
              size="lg"
            />
            <div class="id-meta">
              <strong class="id-name">{{ auth.user.nickname }}</strong>
              <span class="id-handle">@{{ auth.user.username }}</span>
            </div>
          </div>
          <div class="id-badges">
            <span v-if="auth.role" class="badge badge-role" :data-role="auth.role">{{ roleLabel(auth.role) }}</span>
            <span v-if="profile?.createdAt" class="id-date">加入于 {{ formatDate(profile.createdAt) }}</span>
          </div>
          <RouterLink
            class="id-profile-link"
            :to="{ name: 'user-profile', params: { id: auth.user.username } }"
          >
            预览公开主页 →
          </RouterLink>
        </section>

        <!-- 设置分区导航 -->
        <nav class="settings-nav" aria-label="设置分区">
          <button
            v-for="tab in visibleTabs"
            :key="tab.key"
            class="settings-tab-btn"
            :class="{ active: activeTab === tab.key }"
            type="button"
            :aria-current="activeTab === tab.key ? 'page' : undefined"
            @click="setTab(tab.key)"
          >
            <span class="stb-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                <path :d="tabIconPath(tab.key)" />
              </svg>
            </span>
            <span class="stb-text">
              <strong>{{ tab.label }}</strong>
              <small>{{ tab.description }}</small>
            </span>
            <span v-if="tab.key === 'notifications' && notifications.unreadCount > 0" class="stb-dot" aria-hidden="true">
              {{ notifications.unreadCount > 99 ? '99+' : notifications.unreadCount }}
            </span>
          </button>
        </nav>
      </aside>

      <!-- 右侧设置内容区 -->
      <div class="settings-content">
        <!-- ============ Tab 1：个人资料与主页 ============ -->
        <div v-if="activeTab === 'profile'" class="tab-stack">
          <div v-if="profileError" class="form-error">{{ profileError }}</div>

          <!-- 1. 头像与主页地址 -->
          <section class="setting-card">
            <header class="sc-head">
              <div>
                <h2>头像与主页地址</h2>
                <p class="sc-desc">头像与用户名会公开展示在个人主页及你的文章、讨论与资料卡片上。</p>
              </div>
            </header>

            <div class="identity-edit-row">
              <div class="avatar-box">
                <AppAvatar
                  :nickname="editNickname || auth.user?.nickname || ''"
                  :avatar-url="profile?.avatarUrl || auth.user?.avatarUrl || ''"
                  :user-id="auth.user?.id || ''"
                  size="xl"
                />
                <div class="avatar-actions">
                  <FileUploader :extensions="AVATAR_EXTENSIONS" :upload="uploadAvatar" button-text="更换头像" />
                  <span class="hint">支持 PNG / JPG，单文件 ≤ 10MB</span>
                </div>
              </div>

              <div class="handle-box">
                <label class="field-label" for="set-username">主页用户名（Handle）</label>
                <div v-if="usernameError" class="form-error compact-err">{{ usernameError }}</div>
                <form class="handle-form" @submit.prevent="saveUsername">
                  <div class="handle-input-wrap">
                    <span class="handle-prefix" aria-hidden="true">/users/</span>
                    <input
                      id="set-username"
                      v-model="editUsername"
                      type="text"
                      required
                      :minlength="2"
                      :maxlength="32"
                      pattern="[A-Za-z0-9_-]+"
                      placeholder="your-handle"
                    >
                  </div>
                  <button
                    class="btn btn-secondary btn-sm"
                    type="submit"
                    :disabled="savingUsername || !usernameChanged"
                  >
                    {{ savingUsername ? '保存中…' : '更新用户名' }}
                  </button>
                </form>
                <p class="hint">2–32 位字母、数字、<code>-</code> 或 <code>_</code>；修改后旧主页链接会自动跳转新地址。</p>
              </div>
            </div>
          </section>

          <form class="tab-stack" @submit.prevent="saveProfile">
            <!-- 2. 基础资料与链接 -->
            <section class="setting-card">
              <header class="sc-head">
                <div>
                  <h2>基础资料与公开链接</h2>
                  <p class="sc-desc">完善个人身份简介、所在院校/公司与对外主页链接。</p>
                </div>
              </header>

              <div class="form-grid">
                <div class="two-col">
                  <div class="field">
                    <div class="label-row">
                      <label for="set-nickname">昵称 <span class="req">*</span></label>
                      <span class="char-count">{{ editNickname.trim().length }}/{{ NICKNAME_MAX }}</span>
                    </div>
                    <input id="set-nickname" v-model="editNickname" type="text" required :maxlength="NICKNAME_MAX" placeholder="社区内展示的名称">
                  </div>
                  <div class="field">
                    <label for="set-company">公司 / 学校</label>
                    <input id="set-company" v-model="editCompany" type="text" maxlength="100" placeholder="例如：中国科学技术大学">
                  </div>
                </div>

                <div class="field">
                  <div class="label-row">
                    <label for="set-bio">一句话简介</label>
                    <span class="char-count">{{ editBio.length }}/100</span>
                  </div>
                  <textarea id="set-bio" v-model="editBio" maxlength="100" rows="2" placeholder="用一句话介绍你的方向或兴趣…" />
                </div>

                <div class="two-col">
                  <div class="field">
                    <label for="set-location">所在地</label>
                    <input id="set-location" v-model="editLocation" type="text" maxlength="100" placeholder="例如：安徽 · 合肥">
                  </div>
                  <div class="field">
                    <label for="set-link">个人主页链接</label>
                    <input id="set-link" v-model="editLink" type="text" maxlength="200" placeholder="github.com/yourname（可省 https://）">
                  </div>
                </div>

                <div class="field">
                  <span class="field-legend">社交账户（最多 {{ SOCIALS_MAX }} 条）</span>
                  <div class="social-grid">
                    <div v-for="(_, i) in editSocials" :key="i" class="social-input">
                      <span class="social-idx" aria-hidden="true">#{{ i + 1 }}</span>
                      <input
                        v-model="editSocials[i]"
                        type="text"
                        maxlength="200"
                        :placeholder="`社交链接 ${i + 1}（GitHub / 博客 / 即刻等）`"
                        :aria-label="`社交账户链接 ${i + 1}`"
                      >
                    </div>
                  </div>
                </div>

                <div class="field">
                  <span class="field-legend">擅长技术标签（最多 10 个）</span>
                  <TagInput v-model="editSkillTags" />
                </div>
              </div>
            </section>

            <!-- 3. 个人介绍 README -->
            <section class="setting-card">
              <header class="sc-head">
                <div>
                  <h2>个人主页 README</h2>
                  <p class="sc-desc">支持 Markdown 排版与 LaTeX 公式，将展示在个人主页顶部。</p>
                </div>
                <span class="badge badge-gray mono">{{ editReadme.length }} / {{ README_MAX }}</span>
              </header>

              <MarkdownEditor
                v-model="editReadme"
                aria-label="个人介绍 README（Markdown）"
                min-height="15rem"
                placeholder="写一段 Markdown 介绍自己、正在研究的项目或感兴趣的开源方向…"
              />
            </section>

            <!-- 4. 主页置顶内容 -->
            <section class="setting-card">
              <header class="sc-head">
                <div>
                  <h2>主页置顶内容</h2>
                  <p class="sc-desc">挑选最多 6 项你的文章、讨论或资料置顶展示在个人主页显眼位置。</p>
                </div>
                <span class="badge" :class="editPinned.length >= 6 ? 'badge-clay' : 'badge-gray'">
                  已置顶 {{ editPinned.length }} / 6
                </span>
              </header>

              <div class="pin-manage">
                <div v-if="editPinned.length === 0" class="pin-empty">
                  暂未置顶任何内容，可在下方选择你的作品添加置顶。
                </div>
                <ul v-else class="pin-list">
                  <li v-for="(p, idx) in editPinned" :key="`${p.type}:${p.id}`" class="pin-row">
                    <span class="pinned-type">{{ pinTypeLabel(p.type) }}</span>
                    <span class="pin-title">{{ p.title }}</span>
                    <div class="pin-actions">
                      <button class="btn-icon" type="button" :disabled="idx === 0" aria-label="上移" title="上移" @click="movePin(idx, -1)">↑</button>
                      <button class="btn-icon" type="button" :disabled="idx === editPinned.length - 1" aria-label="下移" title="下移" @click="movePin(idx, 1)">↓</button>
                      <button class="btn-icon btn-icon-danger" type="button" aria-label="取消置顶" title="移除" @click="removePin(idx)">×</button>
                    </div>
                  </li>
                </ul>

                <div class="pin-add">
                  <select v-model="pinType" aria-label="置顶类型">
                    <option value="ARTICLE">我的文章</option>
                    <option value="ISSUE">我的讨论</option>
                    <option value="RESOURCE">我的资料</option>
                  </select>
                  <select v-model="pinPickId" aria-label="选择要置顶的内容" :disabled="pinOptionsLoading || addablePinOptions.length === 0">
                    <option value="" disabled>
                      {{ pinOptionsLoading ? '加载中…' : addablePinOptions.length === 0 ? '暂无可添加的条目' : '选择要置顶的内容' }}
                    </option>
                    <option v-for="o in addablePinOptions" :key="o.id" :value="o.id">{{ o.title }}</option>
                  </select>
                  <button class="btn btn-secondary btn-sm" type="button" :disabled="!pinPickId || editPinned.length >= 6" @click="addPin">
                    + 添加置顶
                  </button>
                </div>
              </div>
            </section>

            <!-- 粘性保存操作条 -->
            <div class="sticky-save-bar" :class="{ 'is-dirty': profileDirty }">
              <span class="ssb-status">
                <i class="ssb-dot" :class="{ dirty: profileDirty }" aria-hidden="true" />
                {{ profileDirty ? '你有尚未保存的资料修改' : '所有个人主页资料已同步' }}
              </span>
              <div class="ssb-actions">
                <button
                  v-if="profile && profileDirty"
                  class="btn btn-ghost btn-sm"
                  type="button"
                  :disabled="savingProfile"
                  @click="hydrateProfileForm(profile)"
                >
                  还原更改
                </button>
                <button class="btn btn-primary" type="submit" :disabled="savingProfile">
                  {{ savingProfile ? '保存中…' : '保存资料更改' }}
                </button>
              </div>
            </div>
          </form>
        </div>

        <!-- ============ Tab 2：账号与安全 ============ -->
        <div v-else-if="activeTab === 'account'" class="tab-stack">
          <!-- 账号身份状态总览 -->
          <section class="setting-card">
            <header class="sc-head">
              <div>
                <h2>账号身份与安全状态</h2>
                <p class="sc-desc">
                  {{ auth.role ? (ROLE_DESC[auth.role] ?? '社区正式账号') : '管理密码与账号绑定方式。' }}
                </p>
              </div>
            </header>

            <div class="status-tiles">
              <div class="status-tile">
                <span class="st-k">当前角色</span>
                <div class="st-v">
                  <span v-if="auth.role" class="badge badge-role" :data-role="auth.role">{{ roleLabel(auth.role) }}</span>
                </div>
              </div>
              <div class="status-tile">
                <span class="st-k">绑定邮箱</span>
                <div class="st-v">
                  <strong v-if="auth.user?.email" class="st-text">{{ auth.user.email }}</strong>
                  <span v-else class="badge badge-warn">未绑定邮箱</span>
                </div>
              </div>
              <div class="status-tile">
                <span class="st-k">绑定手机</span>
                <div class="st-v">
                  <strong v-if="auth.user?.phone" class="st-text">{{ auth.user.phone }}</strong>
                  <span class="st-muted">未绑定（可选）</span>
                </div>
              </div>
            </div>
          </section>

          <!-- 修改密码卡片 -->
          <section class="setting-card">
            <button
              class="collapse-trigger"
              type="button"
              :aria-expanded="passwordOpen"
              @click="passwordOpen = !passwordOpen"
            >
              <div class="ct-left">
                <span class="ct-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                    <rect x="5" y="10.5" width="14" height="10" rx="2" />
                    <path d="M8 10.5V7a4 4 0 1 1 8 0v3.5" />
                  </svg>
                </span>
                <div>
                  <h2>修改登录密码</h2>
                  <p class="sc-desc">修改成功后所有已登录设备将自动退出，需使用新密码重新登录。</p>
                </div>
              </div>
              <span class="ct-arrow" :class="{ open: passwordOpen }" aria-hidden="true">▾</span>
            </button>

            <div v-if="passwordOpen" class="collapse-body">
              <div v-if="!auth.user?.email" class="notice-banner notice-banner--warn">
                当前账号尚未绑定邮箱，需先在下方「绑定 / 换绑邮箱与手机号」完成邮箱绑定后方可修改密码。
              </div>
              <div v-if="passwordError" class="form-error">{{ passwordError }}</div>

              <form class="form-grid setting-form-narrow" @submit.prevent="changePassword">
                <div class="field">
                  <label for="sec-pw-cur">当前密码</label>
                  <div class="pw-wrap">
                    <input
                      id="sec-pw-cur"
                      v-model="currentPassword"
                      :type="showPwMap.cur ? 'text' : 'password'"
                      autocomplete="current-password"
                      required
                      :minlength="PASSWORD_MIN"
                      :maxlength="PASSWORD_MAX"
                      placeholder="输入当前使用的登录密码"
                    >
                    <button class="pw-eye" type="button" :aria-label="showPwMap.cur ? '隐藏密码' : '显示密码'" @click="showPwMap.cur = !showPwMap.cur">
                      {{ showPwMap.cur ? '隐藏' : '显示' }}
                    </button>
                  </div>
                </div>

                <div class="two-col">
                  <div class="field">
                    <label for="sec-pw-new">新密码</label>
                    <div class="pw-wrap">
                      <input
                        id="sec-pw-new"
                        v-model="newPassword"
                        :type="showPwMap.next ? 'text' : 'password'"
                        autocomplete="new-password"
                        required
                        :minlength="PASSWORD_MIN"
                        :maxlength="PASSWORD_MAX"
                        placeholder="设置新密码"
                      >
                      <button class="pw-eye" type="button" :aria-label="showPwMap.next ? '隐藏密码' : '显示密码'" @click="showPwMap.next = !showPwMap.next">
                        {{ showPwMap.next ? '隐藏' : '显示' }}
                      </button>
                    </div>
                  </div>
                  <div class="field">
                    <label for="sec-pw-new2">确认新密码</label>
                    <div class="pw-wrap">
                      <input
                        id="sec-pw-new2"
                        v-model="newPassword2"
                        :type="showPwMap.confirm ? 'text' : 'password'"
                        autocomplete="new-password"
                        required
                        :minlength="PASSWORD_MIN"
                        :maxlength="PASSWORD_MAX"
                        placeholder="再次输入新密码"
                      >
                      <button class="pw-eye" type="button" :aria-label="showPwMap.confirm ? '隐藏密码' : '显示密码'" @click="showPwMap.confirm = !showPwMap.confirm">
                        {{ showPwMap.confirm ? '隐藏' : '显示' }}
                      </button>
                    </div>
                  </div>
                </div>

                <!-- 密码规则实时指示 -->
                <ul class="pw-rules" aria-label="密码要求">
                  <li :class="{ ok: passwordChecks.lenOk }"><i />长度 {{ PASSWORD_MIN }}-{{ PASSWORD_MAX }} 位</li>
                  <li :class="{ ok: passwordChecks.kindsOk }"><i />含大写/小写/数字/符号至少两类（当前 {{ passwordChecks.kinds }} 类）</li>
                  <li :class="{ ok: passwordChecks.confirmMatch }"><i />两次输入一致</li>
                </ul>

                <EmailVerification
                  v-model="passwordEmailCode"
                  :email="auth.user?.email ?? ''"
                  purpose="password"
                  input-id="sec-pw-email"
                  :disabled="savingPassword || sendingPwEmailCode || !auth.user?.email"
                  @busy="sendingPwEmailCode = $event"
                />

                <div class="captcha-box">
                  <span class="field-legend">安全图形验证</span>
                  <AuthCaptcha ref="pwCaptchaRef" v-model:captcha-id="pwCaptchaId" v-model="pwCaptchaCode" :disabled="savingPassword || sendingPwEmailCode" />
                </div>

                <div class="form-actions">
                  <button class="btn btn-primary" type="submit" :disabled="savingPassword || sendingPwEmailCode || !auth.user?.email">
                    {{ savingPassword ? '提交中…' : '确认修改密码' }}
                  </button>
                </div>
              </form>
            </div>
          </section>

          <!-- 绑定 / 换绑邮箱与手机号卡片 -->
          <section class="setting-card">
            <button
              class="collapse-trigger"
              type="button"
              :aria-expanded="identifierOpen"
              @click="identifierOpen = !identifierOpen"
            >
              <div class="ct-left">
                <span class="ct-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                    <rect x="2.5" y="5" width="19" height="14" rx="2" />
                    <path d="m3.5 7 8.5 6 8.5-6" />
                  </svg>
                </span>
                <div>
                  <h2>绑定 / 换绑邮箱与手机号</h2>
                  <p class="sc-desc">邮箱用于登录找回与通知接收（换绑需新邮箱验证码）；手机号为可选附加绑定。</p>
                </div>
              </div>
              <span class="ct-arrow" :class="{ open: identifierOpen }" aria-hidden="true">▾</span>
            </button>

            <div v-if="identifierOpen" class="collapse-body">
              <div v-if="identifierError" class="form-error">{{ identifierError }}</div>

              <form class="form-grid setting-form-narrow" @submit.prevent="bindIdentifier">
                <div class="field">
                  <span class="field-legend">选择绑定类型</span>
                  <div class="type-seg" role="radiogroup" aria-label="绑定标识类型">
                    <button
                      class="type-seg-btn"
                      :class="{ active: identifierType === 'email' }"
                      type="button"
                      role="radio"
                      :aria-checked="identifierType === 'email'"
                      :disabled="savingIdentifier || sendingIdEmailCode"
                      @click="identifierType = 'email'"
                    >
                      邮箱地址
                      <small>{{ auth.user?.email ? '已绑定' : '未绑定' }}</small>
                    </button>
                    <button
                      class="type-seg-btn"
                      :class="{ active: identifierType === 'phone' }"
                      type="button"
                      role="radio"
                      :aria-checked="identifierType === 'phone'"
                      :disabled="savingIdentifier || sendingIdEmailCode"
                      @click="identifierType = 'phone'"
                    >
                      手机号码
                      <small>{{ auth.user?.phone ? '已绑定' : '可选' }}</small>
                    </button>
                  </div>
                </div>

                <div class="field">
                  <label for="sec-id-val">{{ identifierType === 'email' ? '新邮箱地址' : '手机号' }}</label>
                  <input
                    id="sec-id-val"
                    v-model="identifierValue"
                    :type="identifierType === 'email' ? 'email' : 'tel'"
                    :inputmode="identifierType === 'email' ? 'email' : 'tel'"
                    :autocomplete="identifierType === 'email' ? 'email' : 'tel'"
                    :placeholder="identifierType === 'email' ? 'name@example.com' : '11 位中国大陆手机号'"
                    :disabled="savingIdentifier || sendingIdEmailCode"
                    required
                  >
                </div>

                <EmailVerification
                  v-if="identifierType === 'email'"
                  v-model="identifierEmailCode"
                  :email="identifierValue"
                  purpose="rebind"
                  input-id="sec-id-email"
                  :disabled="savingIdentifier || sendingIdEmailCode"
                  @busy="sendingIdEmailCode = $event"
                />

                <div class="field">
                  <label for="sec-id-pw">当前密码（验证身份）</label>
                  <input id="sec-id-pw" v-model="identifierPassword" type="password" autocomplete="current-password" placeholder="输入当前登录密码以确认操作" required>
                </div>

                <div class="captcha-box">
                  <span class="field-legend">安全图形验证</span>
                  <AuthCaptcha ref="idCaptchaRef" v-model:captcha-id="idCaptchaId" v-model="idCaptchaCode" :disabled="savingIdentifier || sendingIdEmailCode" />
                </div>

                <div class="form-actions">
                  <button class="btn btn-primary" type="submit" :disabled="savingIdentifier || sendingIdEmailCode">
                    {{ savingIdentifier ? '提交中…' : (identifierType === 'email' ? '确认绑定 / 换绑邮箱' : '确认绑定手机号') }}
                  </button>
                </div>
              </form>
            </div>
          </section>

          <!-- 邀请码转正卡片（仅 VISITOR 可见） -->
          <section v-if="auth.role === 'VISITOR'" class="setting-card setting-card--accent">
            <button
              class="collapse-trigger"
              type="button"
              :aria-expanded="inviteSectionOpen"
              @click="inviteSectionOpen = !inviteSectionOpen"
            >
              <div class="ct-left">
                <span class="ct-icon ct-icon--accent" aria-hidden="true">✦</span>
                <div>
                  <h2>持邀请码转正为学习成员</h2>
                  <p class="sc-desc">输入社区邀请码即可立即解锁作业系统、AI 助手、发帖与资料投稿权限。</p>
                </div>
              </div>
              <span class="ct-arrow" :class="{ open: inviteSectionOpen }" aria-hidden="true">▾</span>
            </button>

            <div v-if="inviteSectionOpen" class="collapse-body">
              <div class="notice-banner notice-banner--warm">
                临时访客账号创建满 7 天后若未转正将自动清理，请尽快联系社区负责人或管理员获取邀请码。
              </div>
              <div v-if="redeemError" class="form-error">{{ redeemError }}</div>

              <form class="form-grid setting-form-narrow" @submit.prevent="redeemInvite">
                <div class="field">
                  <label for="settings-invite">邀请码</label>
                  <input id="settings-invite" v-model="inviteCode" type="text" :maxlength="INVITE_CODE_MAX" required placeholder="输入有效邀请码">
                </div>
                <div class="captcha-box">
                  <span class="field-legend">安全图形验证</span>
                  <AuthCaptcha ref="redeemCaptchaRef" v-model:captcha-id="redeemCaptchaId" v-model="redeemCaptchaCode" />
                </div>
                <div class="form-actions">
                  <button class="btn btn-primary" type="submit" :disabled="savingRedeem">
                    {{ savingRedeem ? '转正中…' : '立即转正为学习成员' }}
                  </button>
                </div>
              </form>
            </div>
          </section>
        </div>

        <!-- ============ Tab 3：通知偏好 ============ -->
        <div v-else-if="activeTab === 'notifications'" class="tab-stack">
          <div v-if="prefsError" class="form-error">{{ prefsError }}</div>

          <section class="setting-card">
            <header class="sc-head">
              <div>
                <h2>邮件提醒与通知策略</h2>
                <p class="sc-desc">控制站内重要动态的邮件副本发送规则，修改即时保存生效。</p>
              </div>
              <span class="badge" :class="emailNoticeEnabled ? 'badge-mineral' : 'badge-gray'">
                {{ prefsLoading ? '加载中…' : emailNoticeEnabled ? '邮件提醒已开启' : '仅站内通知' }}
              </span>
            </header>

            <div class="switch-card" :class="{ 'is-on': emailNoticeEnabled }">
              <div class="swc-info">
                <strong>接收通知邮件副本</strong>
                <p>
                  {{ prefsLoading
                    ? '正在加载当前偏好…'
                    : '开启后，在你不在线时会将回复、审核结果与重要动态同步发送至已验证邮箱；当你正在线上活跃时，回复类邮件会自动抑制以免打扰。' }}
                </p>
              </div>
              <label class="prefs-toggle" aria-label="切换接收通知邮件">
                <input
                  type="checkbox"
                  :checked="emailNoticeEnabled"
                  :disabled="prefsLoading || prefsSaving || !prefsReady"
                  @change="onEmailNoticeChange"
                >
                <span class="prefs-toggle-track" aria-hidden="true" />
              </label>
            </div>

            <div class="notify-scope-grid">
              <div class="scope-item">
                <strong>讨论回复与互动</strong>
                <span>在线时仅发站内通知，离线时附带邮件摘要</span>
              </div>
              <div class="scope-item">
                <strong>文章 / 资料审核结果</strong>
                <span>审核通过或驳回原因会实时站内提醒并发送邮件副本</span>
              </div>
              <div class="scope-item">
                <strong>社区公告与作业更新</strong>
                <span>重要置顶公告与作业发布按偏好同步送达已验证邮箱</span>
              </div>
            </div>
          </section>

          <section class="setting-card">
            <header class="sc-head">
              <div>
                <h2>站内通知中心</h2>
                <p class="sc-desc">站内通知始终保留，可随时查看历史消息与未读提醒。</p>
              </div>
              <span v-if="notifications.unreadCount > 0" class="badge badge-clay">
                {{ notifications.unreadCount }} 条未读
              </span>
            </header>
            <div class="form-actions">
              <RouterLink class="btn btn-secondary" :to="{ name: 'notifications' }">
                前往通知中心 →
              </RouterLink>
            </div>
          </section>
        </div>

        <!-- ============ Tab 4：外观与主题 ============ -->
        <div v-else-if="activeTab === 'appearance'" class="tab-stack">
          <section class="setting-card">
            <header class="sc-head">
              <div>
                <h2>界面主题模式</h2>
                <p class="sc-desc">
                  浅色暖米白与深色炭黑均独立调校色板，支持跟随系统（<code>prefers-color-scheme</code>）或手动锁定，切换立即生效并本地持久化。
                </p>
              </div>
              <span class="badge badge-clay">
                当前生效：{{ resolvedTheme === 'dark' ? '深色模式' : '浅色模式' }}
              </span>
            </header>

            <ThemeModeSwitch variant="cards" />

            <p class="hint theme-footnote">
              偏好设置：{{ themeMode === 'system' ? '跟随系统' : themeMode === 'dark' ? '深色模式' : '浅色模式' }}。
              你也可以随时通过右下角悬浮导航球快速切换主题。
            </p>
          </section>

          <section class="setting-card">
            <header class="sc-head">
              <div>
                <h2>双套色板构成</h2>
                <p class="sc-desc">浅色靠暖白卡片与轻阴影建立层次，深色靠炭黑亮度阶梯、细边框与毛玻璃弹窗保持低眩光。</p>
              </div>
            </header>

            <div class="palette-grid">
              <div class="palette-card">
                <div class="palette-head">
                  <strong>浅色模式 · 暖米白</strong>
                  <span class="badge badge-gray">Light</span>
                </div>
                <div class="swatch-row">
                  <span class="swatch-chip"><i style="background: #F6F4EF; border: 1px solid #E2DDD4" />背景 #F6F4EF</span>
                  <span class="swatch-chip"><i style="background: #FFFFFF; border: 1px solid #E2DDD4" />卡片 #FFFFFF</span>
                  <span class="swatch-chip"><i style="background: #D97758" />主色 #D97758</span>
                  <span class="swatch-chip"><i style="background: #FBE9E2; border: 1px solid #F0CFC4" />浅橙 #FBE9E2</span>
                  <span class="swatch-chip"><i style="background: #22201C" />文字 #22201C</span>
                </div>
              </div>
              <div class="palette-card">
                <div class="palette-head">
                  <strong>深色模式 · 炭黑</strong>
                  <span class="badge badge-gray">Dark</span>
                </div>
                <div class="swatch-row">
                  <span class="swatch-chip"><i style="background: #17181A; border: 1px solid #333438" />背景 #17181A</span>
                  <span class="swatch-chip"><i style="background: #1F2023; border: 1px solid #333438" />卡片 #1F2023</span>
                  <span class="swatch-chip"><i style="background: #E8896B" />主色 #E8896B</span>
                  <span class="swatch-chip"><i style="background: #3A2420; border: 1px solid #5C3730" />暗橙 #3A2420</span>
                  <span class="swatch-chip"><i style="background: #F2EFE9" />文字 #F2EFE9</span>
                </div>
              </div>
            </div>
          </section>
        </div>

        <!-- ============ Tab 5：AI 助手设置（仅 MEMBER+ 可见，VISITOR 完全隐藏） ============ -->
        <div v-else-if="activeTab === 'ai' && auth.canUseAi" class="tab-stack">
          <div v-if="aiError" class="form-error">{{ aiError }}</div>
          <div v-if="aiTestMessage" class="ai-ok-box">{{ aiTestMessage }}</div>
          <LoadingState v-if="aiLoading && !aiConfig" />

          <template v-else>
            <!-- 1. 双模式概览与配额进度 -->
            <section class="setting-card">
              <header class="sc-head">
                <div>
                  <h2>模型模式与实时配额</h2>
                  <p class="sc-desc">选择 AI 助手默认使用的模型通道；站点通用模型与个人 BYOK 独立核算、互不混用。</p>
                </div>
                <div class="sc-head-actions">
                  <span v-if="aiConfig?.apiKeyMasked" class="badge badge-mineral">BYOK {{ aiConfig.apiKeyMasked }}</span>
                  <span v-else class="badge badge-gray">通用模型优先</span>
                  <RouterLink class="btn btn-secondary btn-sm" :to="{ name: 'ai-assistant' }">打开 AI 助手 →</RouterLink>
                </div>
              </header>

              <div class="ai-mode-grid">
                <label class="ai-mode-card" :class="{ 'is-active': aiMode === 'general' }">
                  <div class="ai-mode-title">
                    <strong>
                      <input v-model="aiMode" type="radio" value="general" name="ai-mode">
                      站点通用限额 API
                    </strong>
                    <span class="badge" :class="aiQuota?.generalConfigured ? 'badge-mineral' : 'badge-gray'">
                      {{ aiQuota?.generalConfigured ? (aiQuota.generalModel ?? '可用') : '站点未配置' }}
                    </span>
                  </div>
                  <p>支持日常站内知识库 RAG 问答，每日按角色分配通用调用次数与 Token 额度。</p>
                  <div v-if="aiQuota" class="quota-bars">
                    <div class="qbar-row">
                      <span>今日通用次数</span>
                      <span class="mono">{{ aiQuota.dailyCallUsed }} / {{ aiQuota.dailyCallLimit }}</span>
                    </div>
                    <div class="qbar-track"><div class="qbar-fill" :class="{ warn: generalCallPct >= 80 }" :style="{ width: `${generalCallPct}%` }" /></div>

                    <div class="qbar-row">
                      <span>今日通用 Token</span>
                      <span class="mono">{{ aiQuota.dailyTokenUsed.toLocaleString() }} / {{ aiQuota.dailyTokenLimit.toLocaleString() }}</span>
                    </div>
                    <div class="qbar-track"><div class="qbar-fill qbar-fill--sky" :style="{ width: `${generalTokenPct}%` }" /></div>

                    <span v-if="aiQuota.globalCircuitOpen" class="badge badge-error">全站通用模型已触发熔断</span>
                  </div>
                </label>

                <label class="ai-mode-card" :class="{ 'is-active': aiMode === 'personal' }">
                  <div class="ai-mode-title">
                    <strong>
                      <input v-model="aiMode" type="radio" value="personal" name="ai-mode">
                      个人模型 API（BYOK）
                    </strong>
                    <span class="badge" :class="aiEnabled ? 'badge-mineral' : 'badge-gray'">
                      {{ aiEnabled ? '已启用' : '未启用' }}
                    </span>
                  </div>
                  <p>接入自有 OpenAI 兼容接口，不扣站点通用额度，也不受通用熔断影响。</p>
                  <div v-if="aiQuota" class="quota-bars">
                    <div class="ai-mode-sub">
                      {{ aiConfig?.configured ? `当前模型：${aiConfig.model}（${aiConfig.apiKeyMasked}）` : '尚未配置个人密钥' }}
                    </div>
                    <div class="qbar-row">
                      <span>今日个人次数</span>
                      <span class="mono">{{ aiQuota.personalDailyCallUsed }} / {{ aiQuota.personalDailyCallLimit }}</span>
                    </div>
                    <div class="qbar-track"><div class="qbar-fill qbar-fill--mineral" :style="{ width: `${personalCallPct}%` }" /></div>
                    <div class="qbar-row">
                      <span>今日个人 Token</span>
                      <span class="mono">{{ aiQuota.personalDailyTokenUsed.toLocaleString() }}</span>
                    </div>
                  </div>
                </label>
              </div>
            </section>

            <!-- 2. 个人模型 API（BYOK）配置表单 -->
            <section class="setting-card">
              <header class="sc-head">
                <div>
                  <h2>个人模型 API 配置（BYOK）</h2>
                  <p class="sc-desc">密钥经 AES-256-GCM 信封加密入库且仅脱敏展示；自定义 Base URL 强制 https:// 并通过 SSRF 安全校验。</p>
                </div>
              </header>

              <!-- 服务商快捷预设芯片 -->
              <div v-if="aiConfig?.presets?.length" class="preset-chips" role="group" aria-label="服务商快捷预设">
                <button
                  v-for="p in aiConfig.presets"
                  :key="p.id"
                  class="preset-chip"
                  :class="{ active: aiProvider === p.id }"
                  type="button"
                  @click="applyProviderPreset(p.id)"
                >
                  {{ p.label }}
                </button>
              </div>

              <form class="form-grid ai-config-form" @submit.prevent="saveAiConfig">
                <div class="switch-card switch-card--compact" :class="{ 'is-on': aiEnabled }">
                  <div class="swc-info">
                    <strong>启用个人模型 API（BYOK）</strong>
                    <p>开启后可在对话抽屉或 AI 助手页选用你自己的模型与密钥。</p>
                  </div>
                  <label class="prefs-toggle" aria-label="启用个人模型 API">
                    <input v-model="aiEnabled" type="checkbox">
                    <span class="prefs-toggle-track" aria-hidden="true" />
                  </label>
                </div>

                <div class="two-col">
                  <div class="field">
                    <label for="ai-provider">服务商模板</label>
                    <select id="ai-provider" v-model="aiProvider" @change="onProviderPresetChange">
                      <option v-for="p in (aiConfig?.presets ?? [])" :key="p.id" :value="p.id">{{ p.label }}</option>
                      <option v-if="!aiConfig?.presets?.length" value="openai_compat">OpenAI 兼容自定义</option>
                    </select>
                  </div>
                  <div class="field">
                    <label for="ai-model">模型名称</label>
                    <input id="ai-model" v-model="aiModel" type="text" maxlength="128" placeholder="如 qwen-plus / deepseek-chat / gpt-4o-mini">
                  </div>
                </div>

                <div class="field">
                  <label for="ai-baseurl">Base URL（需 https://）</label>
                  <input id="ai-baseurl" v-model="aiBaseUrl" type="url" maxlength="500" placeholder="https://api.deepseek.com/v1">
                </div>

                <div class="field">
                  <label for="ai-apikey">
                    API Key
                    <span class="opt">{{ aiConfig?.apiKeyMasked ? `（当前：${aiConfig.apiKeyMasked}，留空则保持不变）` : '（加密入库，仅脱敏展示）' }}</span>
                  </label>
                  <div class="pw-wrap">
                    <input
                      id="ai-apikey"
                      v-model="aiApiKey"
                      :type="showAiKey ? 'text' : 'password'"
                      maxlength="500"
                      autocomplete="off"
                      :placeholder="aiConfig?.apiKeyMasked ? '留空保留原 Key，输入新值则覆盖' : 'sk-...'"
                    >
                    <button class="pw-eye" type="button" :aria-label="showAiKey ? '隐藏密钥' : '显示密钥'" @click="showAiKey = !showAiKey">
                      {{ showAiKey ? '隐藏' : '显示' }}
                    </button>
                  </div>
                </div>

                <div class="two-col">
                  <div class="field">
                    <label for="ai-temp">Temperature（0 ~ 2）</label>
                    <input id="ai-temp" v-model.number="aiTemperature" type="number" min="0" max="2" step="0.1">
                  </div>
                  <div class="field">
                    <label for="ai-maxtok">最大输出 Token（64 ~ 8192）</label>
                    <input id="ai-maxtok" v-model.number="aiMaxTokens" type="number" min="64" max="8192" step="64">
                  </div>
                </div>

                <div class="form-actions">
                  <button class="btn btn-primary" type="submit" :disabled="aiSaving">
                    {{ aiSaving ? '保存中…' : '保存 AI 配置' }}
                  </button>
                  <button
                    class="btn btn-secondary"
                    type="button"
                    :disabled="aiTesting || !aiModel.trim() || (!aiBaseUrl.trim() && !aiConfig?.baseUrl)"
                    @click="testAiConnection"
                  >
                    {{ aiTesting ? '测试中…' : '测试连通性' }}
                  </button>
                  <button
                    v-if="aiConfig?.configured"
                    class="btn btn-ghost"
                    :class="{ 'btn-danger': confirmClearKey }"
                    type="button"
                    :disabled="aiSaving"
                    @click="clearAiKey"
                    @blur="confirmClearKey = false"
                  >
                    {{ confirmClearKey ? '再次点击确认清除' : '清除已存密钥' }}
                  </button>
                </div>
              </form>
            </section>

            <!-- 3. 近 30 天用量账本与历史清理 -->
            <section v-if="aiUsage" class="setting-card">
              <header class="sc-head">
                <div>
                  <h2>近 30 天 AI 用量账本</h2>
                  <p class="sc-desc">站点通用模型与个人 BYOK 分别记账；清空聊天历史仅删除消息正文，不会清除已产生的用量与配额记录。</p>
                </div>
              </header>

              <div class="usage-tiles">
                <div class="usage-tile">
                  <span class="ut-label">总调用次数</span>
                  <strong class="mono">{{ aiUsage.totalCalls }} 次</strong>
                  <small class="mono">{{ aiUsage.totalTokens.toLocaleString() }} tokens</small>
                </div>
                <div class="usage-tile">
                  <span class="ut-label">站点通用模型</span>
                  <strong class="mono">{{ aiUsage.generalCalls }} 次</strong>
                  <small class="mono">{{ aiUsage.generalTokens.toLocaleString() }} tokens</small>
                </div>
                <div class="usage-tile">
                  <span class="ut-label">个人 BYOK</span>
                  <strong class="mono">{{ aiUsage.personalCalls }} 次</strong>
                  <small class="mono">{{ aiUsage.personalTokens.toLocaleString() }} tokens</small>
                </div>
              </div>

              <div class="form-actions">
                <RouterLink class="btn btn-secondary btn-sm" :to="{ name: 'ai-assistant' }">前往 AI 助手 →</RouterLink>
                <button
                  class="btn btn-ghost btn-sm"
                  :class="{ 'btn-danger': confirmClearHistory }"
                  type="button"
                  :disabled="aiClearingHistory"
                  @click="clearAiHistory"
                  @blur="confirmClearHistory = false"
                >
                  {{ aiClearingHistory ? '清空中…' : confirmClearHistory ? '再次点击确认清空对话历史' : '清空我的 AI 对话历史' }}
                </button>
              </div>
            </section>
          </template>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.settings-page {
  padding-block: var(--pad-y-page) var(--pad-b-page);
}

.settings-shell {
  display: grid;
  grid-template-columns: 16.5rem minmax(0, 1fr);
  gap: clamp(1.25rem, 2.5vw, 2rem);
  align-items: start;
}

/* ============ 左侧粘性栏 ============ */
.settings-rail {
  position: sticky;
  top: 1.5rem;
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.identity-card {
  background: var(--surface);
  border: var(--bw-sm) solid var(--border);
  border-radius: var(--br-16);
  padding: 1.1rem 1.15rem;
  box-shadow: var(--shadow-sm);
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
}

.id-top {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  min-width: 0;
}

.id-meta {
  display: flex;
  flex-direction: column;
  min-width: 0;
  line-height: 1.3;
}

.id-name {
  font-size: 1rem;
  font-weight: var(--fw-semibold);
  color: var(--text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.id-handle {
  font-size: var(--fs-small);
  color: var(--text-faint);
  font-family: var(--font-mono);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.id-badges {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.id-date {
  font-size: 0.74rem;
  color: var(--text-faint);
}

.id-profile-link {
  display: inline-flex;
  align-items: center;
  font-size: var(--fs-small);
  font-weight: var(--fw-semibold);
  color: var(--accent-strong);
  padding-top: 0.6rem;
  border-top: var(--bw-sm) solid var(--border);
  transition: color var(--t-fast) var(--ease);
}

.id-profile-link:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

/* 左侧导航 */
.settings-nav {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  padding: 0.4rem;
  background: var(--surface);
  border: var(--bw-sm) solid var(--border);
  border-radius: var(--br-16);
  box-shadow: var(--shadow-sm);
}

.settings-tab-btn {
  position: relative;
  display: flex;
  align-items: center;
  gap: 0.7rem;
  width: 100%;
  text-align: left;
  padding: 0.72rem 0.82rem;
  border-radius: var(--br-12);
  border: var(--bw-sm) solid transparent;
  color: var(--text-muted);
  transition:
    background-color var(--t-theme) var(--ease),
    border-color var(--t-theme) var(--ease),
    color var(--t-theme) var(--ease);
}

.settings-tab-btn:hover {
  background: var(--surface-hover);
  color: var(--text-primary);
}

.settings-tab-btn.active {
  background: var(--accent-soft);
  border-color: var(--accent);
  color: var(--accent-strong);
}

.stb-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2rem;
  height: 2rem;
  flex: none;
  border-radius: var(--br-8);
  background: var(--surface-subtle);
  color: var(--text-muted);
  transition: background-color var(--t-theme) var(--ease), color var(--t-theme) var(--ease);
}

.stb-icon svg {
  width: 1.05rem;
  height: 1.05rem;
}

.settings-tab-btn.active .stb-icon {
  background: color-mix(in srgb, var(--accent) 20%, transparent);
  color: var(--accent-strong);
}

.stb-text {
  display: flex;
  flex-direction: column;
  gap: 0.12rem;
  min-width: 0;
  flex: 1;
}

.stb-text strong {
  font-size: var(--fs-meta);
  font-weight: var(--fw-semibold);
  color: var(--text-primary);
  line-height: 1.3;
}

.settings-tab-btn.active .stb-text strong {
  color: var(--accent-strong);
}

.stb-text small {
  font-size: 0.74rem;
  color: var(--text-faint);
  line-height: 1.35;
}

.settings-tab-btn.active .stb-text small {
  color: var(--accent-strong);
  opacity: 0.85;
}

.stb-dot {
  font-style: normal;
  min-width: 1.25rem;
  height: 1.25rem;
  padding: 0 0.35rem;
  border-radius: var(--br-pill);
  background: var(--accent);
  color: var(--on-accent);
  font-size: 0.68rem;
  font-weight: var(--fw-semibold);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-variant-numeric: tabular-nums;
}

/* ============ 右侧卡片与表单体系 ============ */
.settings-content {
  min-width: 0;
}

.tab-stack {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
}

.setting-card {
  background: var(--surface);
  border: var(--bw-sm) solid var(--border);
  border-radius: var(--br-16);
  padding: clamp(1.2rem, 2.4vw, 1.75rem);
  box-shadow: var(--shadow-sm);
}

.setting-card--accent {
  border-color: var(--accent-soft-border);
}

.sc-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem 1rem;
  flex-wrap: wrap;
  margin-bottom: 1.25rem;
  padding-bottom: 0.9rem;
  border-bottom: var(--bw-sm) solid var(--border);
}

.sc-head h2,
.collapse-trigger h2 {
  font-family: var(--font-sans);
  font-size: 1.12rem;
  font-weight: var(--fw-semibold);
  color: var(--text-primary);
  line-height: 1.3;
}

.sc-head-actions {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.sc-desc {
  margin-top: 0.25rem;
  font-size: var(--fs-small);
  color: var(--text-muted);
  line-height: 1.55;
}

.hint {
  display: block;
  font-size: var(--fs-small);
  color: var(--text-faint);
  line-height: 1.55;
}

.opt {
  font-weight: var(--fw-regular);
  color: var(--text-faint);
  font-size: var(--fs-small);
}

.req {
  color: var(--accent-strong);
}

.compact-err {
  margin-bottom: 0.65rem;
}

/* 个人资料 · 头像与 Handle */
.identity-edit-row {
  display: grid;
  grid-template-columns: minmax(15rem, 18rem) minmax(0, 1fr);
  gap: 1.5rem;
  align-items: start;
}

.avatar-box {
  display: flex;
  align-items: center;
  gap: 1rem;
  flex-wrap: wrap;
  padding: 1rem;
  border-radius: var(--br-12);
  border: var(--bw-sm) solid var(--border);
  background: var(--surface-subtle);
}

.avatar-actions {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  min-width: 0;
}

.handle-box {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.field-label {
  font-size: var(--fs-meta);
  font-weight: var(--fw-semibold);
  color: var(--text-primary);
}

.handle-form {
  display: flex;
  align-items: stretch;
  gap: 0.55rem;
  flex-wrap: wrap;
}

.handle-input-wrap {
  flex: 1 1 13rem;
  display: flex;
  align-items: center;
  border: var(--bw-sm) solid var(--input-border);
  border-radius: var(--br-12);
  background: var(--input-bg);
  overflow: hidden;
  transition: border-color var(--t-theme) var(--ease), box-shadow var(--t-theme) var(--ease);
}

.handle-input-wrap:focus-within {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--ring-focus);
}

.handle-prefix {
  padding: 0 0.7rem;
  font-family: var(--font-mono);
  font-size: var(--fs-small);
  color: var(--text-faint);
  background: var(--surface-subtle);
  border-right: var(--bw-sm) solid var(--border);
  min-height: 2.65rem;
  display: inline-flex;
  align-items: center;
  flex: none;
}

.handle-input-wrap input {
  border: 0;
  background: transparent;
  padding: 0.65rem 0.8rem;
  font: inherit;
  color: var(--text-primary);
  width: 100%;
  min-width: 0;
}

.handle-input-wrap input:focus {
  outline: none;
  box-shadow: none;
}

.label-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.5rem;
}

.char-count {
  font-size: 0.76rem;
  color: var(--text-faint);
  font-variant-numeric: tabular-nums;
}

.two-col {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1rem;
}

.social-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.65rem 0.85rem;
}

.social-input {
  display: flex;
  align-items: center;
  border: var(--bw-sm) solid var(--input-border);
  border-radius: var(--br-12);
  background: var(--input-bg);
  overflow: hidden;
  transition: border-color var(--t-theme) var(--ease), box-shadow var(--t-theme) var(--ease);
}

.social-input:focus-within {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--ring-focus);
}

.social-idx {
  padding: 0 0.65rem;
  font-family: var(--font-mono);
  font-size: 0.76rem;
  color: var(--text-faint);
  border-right: var(--bw-sm) solid var(--border);
  min-height: 2.55rem;
  display: inline-flex;
  align-items: center;
  flex: none;
}

.social-input input {
  border: 0;
  background: transparent;
  padding: 0.65rem 0.8rem;
  font: inherit;
  font-size: var(--fs-meta);
  color: var(--text-primary);
  width: 100%;
  min-width: 0;
}

.social-input input:focus {
  outline: none;
  box-shadow: none;
}

/* 置顶管理 */
.pin-empty {
  padding: 1.1rem 1rem;
  text-align: center;
  font-size: var(--fs-small);
  color: var(--text-muted);
  border: var(--bw-md) dashed var(--border-dashed);
  border-radius: var(--br-12);
  background: var(--surface-subtle);
}

.pin-list {
  list-style: none;
  margin: 0 0 0.85rem;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.pin-row {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  padding: 0.55rem 0.8rem;
  border: var(--bw-sm) solid var(--border);
  border-radius: var(--br-12);
  background: var(--surface-subtle);
}

.pinned-type {
  flex: none;
  padding: 0.14rem 0.55rem;
  border-radius: var(--br-pill);
  font-size: 0.72rem;
  font-weight: var(--fw-semibold);
  background: var(--accent-soft);
  color: var(--accent-strong);
  border: var(--bw-sm) solid var(--accent-soft-border);
}

.pin-title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--fs-meta);
  font-weight: var(--fw-medium);
  color: var(--text-primary);
}

.pin-actions {
  display: flex;
  gap: 0.3rem;
  flex: none;
}

.btn-icon {
  width: 1.9rem;
  height: 1.9rem;
  border: var(--bw-sm) solid var(--border);
  border-radius: var(--br-8);
  background: var(--surface);
  font-size: var(--fs-small);
  color: var(--text-muted);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition: background-color var(--t-fast) var(--ease), border-color var(--t-fast) var(--ease), color var(--t-fast) var(--ease);
}

.btn-icon:hover:not(:disabled) {
  background: var(--surface-hover);
  border-color: var(--border-strong);
  color: var(--text-primary);
}

.btn-icon:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.btn-icon-danger:hover:not(:disabled) {
  background: var(--error-bg);
  border-color: var(--error-bd);
  color: var(--error);
}

.pin-add {
  display: flex;
  flex-wrap: wrap;
  gap: 0.55rem;
  align-items: center;
}

.pin-add select {
  flex: 1 1 11rem;
  min-height: 2.5rem;
  padding: 0.45rem 0.75rem;
  border: var(--bw-sm) solid var(--input-border);
  border-radius: var(--br-12);
  background: var(--input-bg);
  color: var(--text-primary);
  font-size: var(--fs-meta);
}

/* 粘性保存条 */
.sticky-save-bar {
  position: sticky;
  bottom: 1rem;
  z-index: 15;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.85rem;
  flex-wrap: wrap;
  padding: 0.8rem 1.15rem;
  border-radius: var(--br-16);
  border: var(--bw-sm) solid var(--border);
  background: color-mix(in srgb, var(--surface) 92%, transparent);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  box-shadow: var(--shadow);
}

.sticky-save-bar.is-dirty {
  border-color: var(--accent);
}

.ssb-status {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  font-size: var(--fs-small);
  color: var(--text-muted);
}

.ssb-dot {
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 50%;
  background: var(--success);
}

.ssb-dot.dirty {
  background: var(--accent);
}

.ssb-actions {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  margin-left: auto;
}

/* ============ Tab 2：账号与安全 ============ */
.status-tiles {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.85rem;
}

.status-tile {
  padding: 0.85rem 1rem;
  border-radius: var(--br-12);
  border: var(--bw-sm) solid var(--border);
  background: var(--surface-subtle);
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  min-width: 0;
}

.st-k {
  font-size: 0.76rem;
  color: var(--text-faint);
}

.st-v {
  min-width: 0;
}

.st-text {
  display: block;
  font-size: var(--fs-meta);
  font-weight: var(--fw-semibold);
  color: var(--text-primary);
  overflow-wrap: anywhere;
}

.st-muted {
  font-size: var(--fs-small);
  color: var(--text-muted);
}

.collapse-trigger {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.85rem;
  text-align: left;
}

.ct-left {
  display: flex;
  align-items: flex-start;
  gap: 0.75rem;
  min-width: 0;
}

.ct-icon {
  width: 2.25rem;
  height: 2.25rem;
  flex: none;
  border-radius: var(--br-10, 10px);
  background: var(--surface-subtle);
  border: var(--bw-sm) solid var(--border);
  color: var(--text-muted);
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.ct-icon svg {
  width: 1.1rem;
  height: 1.1rem;
}

.ct-icon--accent {
  background: var(--accent-soft);
  border-color: var(--accent-soft-border);
  color: var(--accent-strong);
  font-size: 1rem;
}

.ct-arrow {
  font-size: 1rem;
  color: var(--text-faint);
  transition: transform var(--t-fast) var(--ease);
  flex: none;
}

.ct-arrow.open {
  transform: rotate(180deg);
}

.collapse-body {
  margin-top: 1.15rem;
  padding-top: 1.15rem;
  border-top: var(--bw-sm) solid var(--border);
}

.setting-form-narrow {
  max-width: 36rem;
}

.notice-banner {
  padding: 0.75rem 1rem;
  border-radius: var(--br-12);
  font-size: var(--fs-small);
  line-height: 1.55;
  margin-bottom: 1rem;
  border: var(--bw-sm) solid transparent;
}

.notice-banner--warn {
  background: var(--warning-bg);
  border-color: var(--warning-bd);
  color: var(--warning);
}

.notice-banner--warm {
  background: var(--accent-soft);
  border-color: var(--accent-soft-border);
  color: var(--accent-strong);
}

.pw-wrap {
  position: relative;
  display: flex;
  align-items: center;
}

.pw-wrap input {
  padding-right: 3.5rem;
}

.pw-eye {
  position: absolute;
  right: 0.5rem;
  padding: 0.28rem 0.55rem;
  border-radius: var(--br-6);
  font-size: 0.76rem;
  color: var(--text-muted);
}

.pw-eye:hover {
  background: var(--surface-hover);
  color: var(--text-primary);
}

.pw-rules {
  list-style: none;
  margin: -0.35rem 0 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem 1.1rem;
  font-size: 0.78rem;
  color: var(--text-faint);
}

.pw-rules li {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
}

.pw-rules li i {
  width: 0.45rem;
  height: 0.45rem;
  border-radius: 50%;
  background: var(--border-strong);
}

.pw-rules li.ok {
  color: var(--success);
  font-weight: var(--fw-medium);
}

.pw-rules li.ok i {
  background: var(--success);
}

.captcha-box {
  padding: 0.9rem 1rem;
  border-radius: var(--br-12);
  border: var(--bw-sm) solid var(--border);
  background: var(--surface-subtle);
}

.type-seg {
  display: inline-flex;
  gap: 0.45rem;
  flex-wrap: wrap;
}

.type-seg-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.55rem 0.95rem;
  border-radius: var(--br-12);
  border: var(--bw-sm) solid var(--border);
  background: var(--surface-subtle);
  color: var(--text-muted);
  font-size: var(--fs-meta);
  font-weight: var(--fw-medium);
  transition: background-color var(--t-theme) var(--ease), border-color var(--t-theme) var(--ease), color var(--t-theme) var(--ease);
}

.type-seg-btn small {
  font-size: 0.72rem;
  padding: 0.08rem 0.42rem;
  border-radius: var(--br-pill);
  background: var(--surface);
  color: var(--text-faint);
}

.type-seg-btn:hover:not(:disabled) {
  background: var(--surface-hover);
  color: var(--text-primary);
}

.type-seg-btn.active {
  background: var(--accent-soft);
  border-color: var(--accent);
  color: var(--accent-strong);
  font-weight: var(--fw-semibold);
}

.type-seg-btn.active small {
  background: var(--surface);
  color: var(--accent-strong);
}

/* ============ Tab 3：通知偏好 ============ */
.switch-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1.25rem;
  padding: 1.1rem 1.2rem;
  border-radius: var(--br-12);
  border: var(--bw-sm) solid var(--border);
  background: var(--surface-subtle);
  margin-bottom: 1.15rem;
  transition: border-color var(--t-theme) var(--ease), background-color var(--t-theme) var(--ease);
}

.switch-card.is-on {
  border-color: var(--accent-soft-border);
  background: var(--accent-soft);
}

.switch-card--compact {
  padding: 0.85rem 1rem;
  margin-bottom: 0.25rem;
}

.swc-info strong {
  display: block;
  font-size: var(--fs-meta);
  font-weight: var(--fw-semibold);
  color: var(--text-primary);
  margin-bottom: 0.2rem;
}

.swc-info p {
  font-size: var(--fs-small);
  color: var(--text-muted);
  line-height: 1.55;
}

.notify-scope-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.8rem;
}

.scope-item {
  padding: 0.85rem 0.95rem;
  border-radius: var(--br-12);
  border: var(--bw-sm) solid var(--border);
  background: var(--surface);
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.scope-item strong {
  font-size: var(--fs-small);
  color: var(--text-primary);
}

.scope-item span {
  font-size: 0.78rem;
  color: var(--text-muted);
  line-height: 1.5;
}

.prefs-toggle {
  position: relative;
  display: inline-flex;
  align-items: center;
  cursor: pointer;
  flex: none;
}

.prefs-toggle input {
  position: absolute;
  opacity: 0;
  width: 1px;
  height: 1px;
}

.prefs-toggle-track {
  position: relative;
  flex: none;
  width: 2.85rem;
  height: 1.6rem;
  border-radius: var(--br-pill);
  border: var(--bw-sm) solid var(--border-strong);
  background: var(--surface-hover);
  transition: background-color var(--t-theme) var(--ease), border-color var(--t-theme) var(--ease), box-shadow var(--t-fast) var(--ease);
}

.prefs-toggle-track::after {
  content: '';
  position: absolute;
  top: 0.16rem;
  left: 0.16rem;
  width: 1.22rem;
  height: 1.22rem;
  border-radius: 50%;
  background: var(--toggle-knob);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.22);
  transition: transform var(--t-fast) var(--ease);
}

.prefs-toggle input:focus-visible + .prefs-toggle-track {
  outline: var(--bw-lg) solid var(--accent);
  outline-offset: 2px;
}

.prefs-toggle input:checked + .prefs-toggle-track {
  background: var(--accent);
  border-color: var(--accent);
}

.prefs-toggle input:checked + .prefs-toggle-track::after {
  transform: translateX(1.24rem);
}

/* ============ Tab 4：外观与主题 ============ */
.theme-footnote {
  margin-top: 1rem;
}

.palette-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.9rem;
}

.palette-card {
  padding: 1rem 1.1rem;
  border-radius: var(--br-12);
  border: var(--bw-sm) solid var(--border);
  background: var(--surface-subtle);
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.palette-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.palette-head strong {
  font-size: var(--fs-meta);
  color: var(--text-primary);
}

.swatch-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.swatch-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.24rem 0.58rem;
  border-radius: var(--br-pill);
  background: var(--surface);
  border: var(--bw-sm) solid var(--border);
  font-size: 0.74rem;
  color: var(--text-muted);
  font-family: var(--font-mono);
}

.swatch-chip i {
  width: 0.85rem;
  height: 0.85rem;
  border-radius: 50%;
  flex: none;
}

/* ============ Tab 5：AI 助手设置 ============ */
.ai-ok-box {
  padding: 0.75rem 1rem;
  border-radius: var(--br-12);
  background: var(--success-bg);
  border: var(--bw-sm) solid var(--success-bd);
  color: var(--success);
  font-size: var(--fs-meta);
}

.ai-mode-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.95rem;
}

.ai-mode-card {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding: 1.05rem 1.15rem;
  border-radius: var(--br-12);
  border: var(--bw-md) solid var(--border);
  background: var(--surface-subtle);
  cursor: pointer;
  transition: border-color var(--t-theme) var(--ease), background-color var(--t-theme) var(--ease), box-shadow var(--t-fast) var(--ease);
}

.ai-mode-card:hover {
  background: var(--surface-hover);
}

.ai-mode-card.is-active {
  border-color: var(--accent);
  background: var(--accent-soft);
  box-shadow: 0 0 0 3px var(--ring-focus);
}

.ai-mode-title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.ai-mode-title strong {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  font-size: var(--fs-meta);
  color: var(--text-primary);
}

.ai-mode-card p {
  font-size: var(--fs-small);
  color: var(--text-muted);
  line-height: 1.55;
}

.quota-bars {
  margin-top: auto;
  padding-top: 0.6rem;
  border-top: var(--bw-sm) solid var(--border);
  display: flex;
  flex-direction: column;
  gap: 0.38rem;
}

.ai-mode-sub {
  font-size: var(--fs-small);
  color: var(--text-primary);
  margin-bottom: 0.2rem;
}

.qbar-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  font-size: 0.76rem;
  color: var(--text-muted);
}

.qbar-track {
  height: 0.4rem;
  border-radius: var(--br-pill);
  background: var(--surface);
  overflow: hidden;
  border: var(--bw-hair) solid var(--border);
}

.qbar-fill {
  height: 100%;
  border-radius: var(--br-pill);
  background: var(--accent);
  transition: width var(--t-med) var(--ease);
}

.qbar-fill.warn {
  background: var(--warning);
}

.qbar-fill--sky {
  background: var(--info);
}

.qbar-fill--mineral {
  background: var(--success);
}

.preset-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
  margin-bottom: 1.15rem;
}

.preset-chip {
  padding: 0.34rem 0.75rem;
  border-radius: var(--br-pill);
  border: var(--bw-sm) solid var(--border);
  background: var(--surface-subtle);
  color: var(--text-muted);
  font-size: var(--fs-small);
  font-weight: var(--fw-medium);
  transition: background-color var(--t-theme) var(--ease), border-color var(--t-theme) var(--ease), color var(--t-theme) var(--ease);
}

.preset-chip:hover {
  background: var(--surface-hover);
  color: var(--text-primary);
}

.preset-chip.active {
  background: var(--accent-soft);
  border-color: var(--accent);
  color: var(--accent-strong);
  font-weight: var(--fw-semibold);
}

.usage-tiles {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.85rem;
  margin-bottom: 1.15rem;
}

.usage-tile {
  padding: 0.9rem 1rem;
  border-radius: var(--br-12);
  border: var(--bw-sm) solid var(--border);
  background: var(--surface-subtle);
  display: flex;
  flex-direction: column;
  gap: 0.22rem;
}

.ut-label {
  font-size: 0.76rem;
  color: var(--text-faint);
}

.usage-tile strong {
  font-size: 1.15rem;
  color: var(--text-primary);
}

.usage-tile small {
  font-size: 0.76rem;
  color: var(--text-muted);
}

/* ============ 响应式 ============ */
@media (max-width: 960px) {
  .settings-shell {
    grid-template-columns: 1fr;
  }

  .settings-rail {
    position: static;
    gap: 0.85rem;
  }

  .identity-card {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    padding: 0.9rem 1rem;
  }

  .id-profile-link {
    border-top: 0;
    padding-top: 0;
    margin-left: auto;
  }

  .settings-nav {
    flex-direction: row;
    overflow-x: auto;
    gap: 0.35rem;
    padding: 0.35rem;
  }

  .settings-tab-btn {
    flex: 0 0 auto;
    width: auto;
    min-width: max-content;
    padding: 0.55rem 0.85rem;
  }

  .stb-text small {
    display: none;
  }

  .stb-icon {
    width: 1.65rem;
    height: 1.65rem;
  }
}

@media (max-width: 680px) {
  .identity-edit-row,
  .two-col,
  .social-grid,
  .status-tiles,
  .notify-scope-grid,
  .palette-grid,
  .ai-mode-grid,
  .usage-tiles {
    grid-template-columns: 1fr;
  }

  .switch-card {
    align-items: flex-start;
  }

  .sticky-save-bar {
    bottom: calc(4.75rem + env(safe-area-inset-bottom, 0px));
  }

  .ssb-actions {
    width: 100%;
  }

  .ssb-actions .btn {
    flex: 1;
  }
}
</style>
