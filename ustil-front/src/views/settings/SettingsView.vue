<script setup lang="ts">
/* 独立设置中心（/settings）：四 Tab（个人资料与主页 / 账号与安全 / 通知偏好 / AI 助手[MEMBER+]） */

import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { describeError, isForbidden } from '@/api/error'
import { aiApi, articlesApi, authApi, issuesApi, resourcesApi, usersApi } from '@/api/request'
import type { AiModelMode, AiQuotaSnapshot, AiUsageView, AiUserConfig, PinnedItem, UserProfile } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { useToastStore } from '@/stores/toast'
import {
  INVITE_CODE_MAX,
  NICKNAME_MAX,
  PASSWORD_MAX,
  PASSWORD_MIN,
  README_MAX,
  SOCIALS_MAX,
} from '@/utils/limits'
import { roleLabel } from '@/utils/format'
import { AVATAR_EXTENSIONS } from '@/utils/upload'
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
import AppAvatar from '@/components/AppAvatar.vue'
import AuthCaptcha from '@/components/AuthCaptcha.vue'
import EmailVerification from '@/components/EmailVerification.vue'
import EmptyState from '@/components/EmptyState.vue'
import FileUploader from '@/components/FileUploader.vue'
import ContentLayout from '@/components/layout/ContentLayout.vue'
import LoadingState from '@/components/LoadingState.vue'
import MarkdownEditor from '@/components/MarkdownEditor.vue'
import PageHeader from '@/components/layout/PageHeader.vue'
import TagInput from '@/components/TagInput.vue'
import ThemeModeSwitch from '@/components/ThemeModeSwitch.vue'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const toast = useToastStore()

const profile = ref<UserProfile | null>(null)
const loading = ref(true)
const loadError = ref('')

const visibleTabs = computed(() => getVisibleSettingsTabs(auth.role))
const activeTab = ref<SettingsTabKey>('profile')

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
const passwordEmailCode = ref('')
const sendingPwEmailCode = ref(false)
const pwCaptchaId = ref('')
const pwCaptchaCode = ref('')
const pwCaptchaRef = ref<InstanceType<typeof AuthCaptcha> | null>(null)
const passwordError = ref('')
const savingPassword = ref(false)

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

const addablePinOptions = computed(() =>
  pinOptions.value.filter((o) => !editPinned.value.some((p) => p.type === pinType.value && p.id === o.id)),
)

function pinTypeLabel(type: PinnedItem['type']): string {
  return type === 'ARTICLE' ? '文章' : type === 'ISSUE' ? '讨论' : '资源'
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
  if (route.query.section === 'invite' && auth.role === 'VISITOR') {
    inviteSectionOpen.value = true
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

// —— Tab 4：AI 助手设置（MEMBER+ 可见，VISITOR 隐藏） ——
const aiConfig = ref<AiUserConfig | null>(null)
const aiQuota = ref<AiQuotaSnapshot | null>(null)
const aiUsage = ref<AiUsageView | null>(null)
const aiLoading = ref(false)
const aiSaving = ref(false)
const aiTesting = ref(false)
const aiError = ref('')
const aiTestMessage = ref('')
const aiMode = ref<AiModelMode>('general')
const aiEnabled = ref(false)
const aiProvider = ref('openai_compat')
const aiBaseUrl = ref('')
const aiApiKey = ref('')
const aiModel = ref('')
const aiTemperature = ref(0.7)
const aiMaxTokens = ref(1024)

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

function onProviderPresetChange(): void {
  const preset = aiConfig.value?.presets.find((p) => p.id === aiProvider.value)
  if (!preset) return
  if (preset.baseUrl) aiBaseUrl.value = preset.baseUrl
  if (preset.defaultModel) aiModel.value = preset.defaultModel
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
  if (aiSaving.value) return
  aiSaving.value = true
  aiError.value = ''
  try {
    const updated = await usersApi.updateAiConfig({ clearApiKey: true, mode: 'general' })
    applyAiConfig(updated)
    aiQuota.value = await aiApi.quota()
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
  try {
    const res = await aiApi.clearConversations()
    const [usage, quota] = await Promise.all([usersApi.getAiUsage(30), aiApi.quota()])
    aiUsage.value = usage
    aiQuota.value = quota
    toast.show(`已清空 ${res.deletedConversations} 条历史对话（已产生的用量与配额记录保持不变）`)
  } catch (err) {
    toast.show(describeError(err))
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
  <ContentLayout variant="single">
    <PageHeader title="账号与设置" subtitle="管理个人主页资料、账号安全、通知偏好与 AI 助手配置。">
      <template #actions>
        <RouterLink
          v-if="auth.user?.username"
          class="btn btn-secondary btn-sm"
          :to="{ name: 'user-profile', params: { id: auth.user.username } }"
        >
          查看个人主页
        </RouterLink>
      </template>
    </PageHeader>

    <LoadingState v-if="loading" />
    <EmptyState v-else-if="loadError" title="加载失败" :hint="loadError">
      <button class="btn btn-sm btn-secondary" type="button" @click="load">重试</button>
    </EmptyState>

    <div v-else class="settings-shell">
      <!-- 左侧纵向 Tab（≤820px 转顶部横向 Tab） -->
      <nav class="settings-nav" aria-label="设置分区">
        <button
          v-for="tab in visibleTabs"
          :key="tab.key"
          class="settings-tab-btn"
          :class="{ active: activeTab === tab.key }"
          type="button"
          @click="setTab(tab.key)"
        >
          <strong>{{ tab.label }}</strong>
          <small>{{ tab.description }}</small>
        </button>
      </nav>

      <!-- 右侧设置内容面板 -->
      <div class="settings-panel">
        <!-- Tab 1：个人资料与主页 -->
        <section v-if="activeTab === 'profile'" class="panel-card">
          <h2>个人资料与主页</h2>
          <p class="panel-lead">这些信息将公开展示在你的个人主页。</p>

          <div v-if="profileError" class="form-error">{{ profileError }}</div>

          <!-- 头像 -->
          <div class="setting-block">
            <h3>头像</h3>
            <div class="avatar-upload-row">
              <AppAvatar
                :nickname="editNickname || auth.user?.nickname || ''"
                :avatar-url="profile?.avatarUrl || auth.user?.avatarUrl || ''"
                :user-id="auth.user?.id || ''"
                size="xl"
              />
              <FileUploader :extensions="AVATAR_EXTENSIONS" :upload="uploadAvatar" button-text="更换头像" />
            </div>
          </div>

          <!-- 用户名（主页地址 handle） -->
          <div class="setting-block">
            <h3>用户名（主页地址）</h3>
            <p class="hint">主页地址为 /users/用户名，改动后旧链接将自动跳转新地址。</p>
            <div v-if="usernameError" class="form-error">{{ usernameError }}</div>
            <form class="form-grid setting-form-narrow" @submit.prevent="saveUsername">
              <div class="field">
                <label for="set-username">用户名</label>
                <input id="set-username" v-model="editUsername" type="text" required :minlength="2" :maxlength="32" pattern="[A-Za-z0-9_-]+">
              </div>
              <button class="btn btn-primary btn-sm" type="submit" :disabled="savingUsername">
                {{ savingUsername ? '保存中…' : '保存用户名' }}
              </button>
            </form>
          </div>

          <!-- 详细资料与 README / 置顶 -->
          <form class="form-grid" @submit.prevent="saveProfile">
            <div class="field">
              <label for="set-nickname">昵称</label>
              <input id="set-nickname" v-model="editNickname" type="text" required :maxlength="NICKNAME_MAX">
            </div>

            <div class="field">
              <label for="set-bio">一句话简介</label>
              <textarea id="set-bio" v-model="editBio" :maxlength="100" rows="3" />
              <span class="hint">{{ editBio.length }}/100</span>
            </div>

            <div class="two-col">
              <div class="field">
                <label for="set-company">公司 / 学校</label>
                <input id="set-company" v-model="editCompany" type="text" :maxlength="100">
              </div>
              <div class="field">
                <label for="set-location">所在地</label>
                <input id="set-location" v-model="editLocation" type="text" :maxlength="100">
              </div>
            </div>

            <div class="field">
              <label for="set-link">个人链接</label>
              <input id="set-link" v-model="editLink" type="text" :maxlength="200" placeholder="example.com">
            </div>

            <div class="field">
              <span class="field-legend">社交账户（最多 {{ SOCIALS_MAX }} 条，可填裸域名）</span>
              <div class="social-grid">
                <input
                  v-for="(_, i) in editSocials"
                  :key="i"
                  v-model="editSocials[i]"
                  type="text"
                  :maxlength="200"
                  :placeholder="`链接 ${i + 1}`"
                  :aria-label="`社交账户链接 ${i + 1}`"
                >
              </div>
            </div>

            <div class="field">
              <span class="field-legend">擅长标签（最多 10 个）</span>
              <TagInput v-model="editSkillTags" />
            </div>

            <div class="field">
              <span class="field-legend">个人介绍 README（Markdown，{{ editReadme.length }}/{{ README_MAX }}）</span>
              <MarkdownEditor
                v-model="editReadme"
                aria-label="个人介绍 README（Markdown）"
                min-height="16rem"
                placeholder="用 Markdown 介绍自己，支持 LaTeX 公式"
              />
            </div>

            <div class="field">
              <span class="field-legend">置顶内容（{{ editPinned.length }}/6）</span>
              <div class="pin-manage">
                <div v-for="(p, idx) in editPinned" :key="`${p.type}:${p.id}`" class="pin-row">
                  <span class="pinned-type">{{ pinTypeLabel(p.type) }}</span>
                  <span class="pin-title">{{ p.title }}</span>
                  <div class="pin-actions">
                    <button class="btn-icon" type="button" :disabled="idx === 0" aria-label="上移" @click="movePin(idx, -1)">↑</button>
                    <button class="btn-icon" type="button" :disabled="idx === editPinned.length - 1" aria-label="下移" @click="movePin(idx, 1)">↓</button>
                    <button class="btn-icon btn-icon-danger" type="button" aria-label="取消置顶" @click="removePin(idx)">×</button>
                  </div>
                </div>
                <div class="pin-add">
                  <select v-model="pinType" aria-label="置顶类型">
                    <option value="ARTICLE">文章</option>
                    <option value="ISSUE">讨论</option>
                    <option value="RESOURCE">资源</option>
                  </select>
                  <select v-model="pinPickId" aria-label="选择要置顶的内容" :disabled="pinOptionsLoading">
                    <option value="" disabled>{{ pinOptionsLoading ? '加载中…' : '选择要置顶的内容' }}</option>
                    <option v-for="o in addablePinOptions" :key="o.id" :value="o.id">{{ o.title }}</option>
                  </select>
                  <button class="btn btn-secondary btn-sm" type="button" :disabled="!pinPickId || editPinned.length >= 6" @click="addPin">
                    添加置顶
                  </button>
                </div>
              </div>
            </div>

            <div class="form-actions">
              <button class="btn btn-clay" type="submit" :disabled="savingProfile">
                {{ savingProfile ? '保存中…' : '保存资料' }}
              </button>
              <button v-if="profile" class="btn btn-ghost" type="button" @click="hydrateProfileForm(profile)">
                还原更改
              </button>
            </div>
          </form>
        </section>

        <!-- Tab 2：账号与安全 -->
        <section v-else-if="activeTab === 'account'" class="panel-card">
          <h2>账号与安全</h2>
          <p class="panel-lead">
            当前身份：<span v-if="auth.role" class="badge badge-role" :data-role="auth.role">{{ roleLabel(auth.role) }}</span>
            · {{ auth.user?.email ? `已绑定邮箱：${auth.user.email}` : '未绑定邮箱' }}{{ auth.user?.phone ? ` · 手机：${auth.user.phone}` : '' }}
          </p>

          <!-- 修改密码 -->
          <details class="security-group" open>
            <summary>修改密码</summary>
            <p class="hint">需当前密码与邮箱验证码；修改成功后所有设备将退出登录。</p>
            <div v-if="passwordError" class="form-error">{{ passwordError }}</div>
            <form class="form-grid setting-form-narrow" @submit.prevent="changePassword">
              <div class="field">
                <label for="sec-pw-cur">当前密码</label>
                <input id="sec-pw-cur" v-model="currentPassword" type="password" autocomplete="current-password" required :minlength="PASSWORD_MIN" :maxlength="PASSWORD_MAX">
              </div>
              <div class="field">
                <label for="sec-pw-new">新密码</label>
                <input id="sec-pw-new" v-model="newPassword" type="password" autocomplete="new-password" required :minlength="PASSWORD_MIN" :maxlength="PASSWORD_MAX">
                <span class="hint">{{ PASSWORD_MIN }}-{{ PASSWORD_MAX }} 位，需包含大写字母、小写字母、数字、符号中的至少两类</span>
              </div>
              <div class="field">
                <label for="sec-pw-new2">确认新密码</label>
                <input id="sec-pw-new2" v-model="newPassword2" type="password" autocomplete="new-password" required :minlength="PASSWORD_MIN" :maxlength="PASSWORD_MAX">
              </div>
              <EmailVerification v-model="passwordEmailCode" :email="auth.user?.email ?? ''" purpose="password" input-id="sec-pw-email" :disabled="savingPassword || sendingPwEmailCode" @busy="sendingPwEmailCode = $event" />
              <div class="field">
                <span class="field-legend">图形验证码</span>
                <AuthCaptcha ref="pwCaptchaRef" v-model:captcha-id="pwCaptchaId" v-model="pwCaptchaCode" :disabled="savingPassword || sendingPwEmailCode" />
              </div>
              <button class="btn btn-primary" type="submit" :disabled="savingPassword || sendingPwEmailCode">
                {{ savingPassword ? '提交中…' : '修改密码' }}
              </button>
            </form>
          </details>

          <!-- 绑定 / 换绑邮箱与手机号 -->
          <details class="security-group" :open="route.query.section !== 'invite'">
            <summary>绑定 / 换绑邮箱与手机号</summary>
            <p class="hint">{{ auth.user?.email ? `当前绑定邮箱：${auth.user.email}` : '当前未绑定邮箱' }}{{ auth.user?.phone ? ` · 手机号：${auth.user.phone}` : '' }}；换绑邮箱需新邮箱验证码，绑定手机号无需。</p>
            <div v-if="identifierError" class="form-error">{{ identifierError }}</div>
            <form class="form-grid setting-form-narrow" @submit.prevent="bindIdentifier">
              <div class="field">
                <label for="sec-id-type">类型</label>
                <select id="sec-id-type" v-model="identifierType" :disabled="savingIdentifier || sendingIdEmailCode">
                  <option value="email">邮箱</option>
                  <option value="phone">手机号</option>
                </select>
              </div>
              <div class="field">
                <label for="sec-id-val">{{ identifierType === 'email' ? '新邮箱地址' : '手机号' }}</label>
                <input id="sec-id-val" v-model="identifierValue" :type="identifierType === 'email' ? 'email' : 'tel'" :inputmode="identifierType === 'email' ? 'email' : 'tel'" :autocomplete="identifierType === 'email' ? 'email' : 'tel'" :disabled="savingIdentifier || sendingIdEmailCode" required>
              </div>
              <EmailVerification v-if="identifierType === 'email'" v-model="identifierEmailCode" :email="identifierValue" purpose="rebind" input-id="sec-id-email" :disabled="savingIdentifier || sendingIdEmailCode" @busy="sendingIdEmailCode = $event" />
              <div class="field">
                <label for="sec-id-pw">当前密码（验证身份）</label>
                <input id="sec-id-pw" v-model="identifierPassword" type="password" autocomplete="current-password" required>
              </div>
              <div class="field">
                <span class="field-legend">图形验证码</span>
                <AuthCaptcha ref="idCaptchaRef" v-model:captcha-id="idCaptchaId" v-model="idCaptchaCode" :disabled="savingIdentifier || sendingIdEmailCode" />
              </div>
              <button class="btn btn-primary" type="submit" :disabled="savingIdentifier || sendingIdEmailCode">
                {{ savingIdentifier ? '提交中…' : '确认绑定' }}
              </button>
            </form>
          </details>

          <!-- 邀请码转正（仅 VISITOR 可见） -->
          <details v-if="auth.role === 'VISITOR'" class="security-group" :open="inviteSectionOpen || route.query.section === 'invite'">
            <summary>持邀请码转正</summary>
            <p class="hint">持邀请码可立即成为学习成员；临时访客账号满 7 天将自动删除。</p>
            <div v-if="redeemError" class="form-error">{{ redeemError }}</div>
            <form class="form-grid setting-form-narrow" @submit.prevent="redeemInvite">
              <div class="field">
                <label for="settings-invite">邀请码</label>
                <input id="settings-invite" v-model="inviteCode" type="text" :maxlength="INVITE_CODE_MAX" required placeholder="输入邀请码">
              </div>
              <div class="field">
                <span class="field-legend">图形验证码</span>
                <AuthCaptcha ref="redeemCaptchaRef" v-model:captcha-id="redeemCaptchaId" v-model="redeemCaptchaCode" />
              </div>
              <button class="btn btn-clay" type="submit" :disabled="savingRedeem">
                {{ savingRedeem ? '提交中…' : '转正为学习成员' }}
              </button>
            </form>
          </details>
        </section>

        <!-- Tab 3：通知偏好 -->
        <section v-else-if="activeTab === 'notifications'" class="panel-card">
          <h2>通知偏好</h2>
          <p class="panel-lead">配置站内通知的邮件副本提醒策略。</p>

          <div v-if="prefsError" class="form-error">{{ prefsError }}</div>

          <div class="setting-block">
            <label class="prefs-toggle">
              <input
                type="checkbox"
                :checked="emailNoticeEnabled"
                :disabled="prefsLoading || prefsSaving || !prefsReady"
                @change="onEmailNoticeChange"
              >
              <span class="prefs-toggle-track" aria-hidden="true" />
              <span class="prefs-toggle-text">接收通知邮件</span>
            </label>
            <p class="hint">
              {{ prefsLoading ? '正在加载当前偏好…' : '开启后，在你不在线时会将回复等重要动态同步发送至已验证邮箱；关闭后仅保留站内通知。' }}
            </p>
          </div>

          <div class="setting-block">
            <h3>站内通知中心</h3>
            <p class="hint">查看全部历史通知、管理未读状态。</p>
            <div class="form-actions">
              <RouterLink class="btn btn-secondary btn-sm" :to="{ name: 'notifications' }">
                前往通知中心 →
              </RouterLink>
            </div>
          </div>
        </section>

        <!-- Tab 4：外观与主题（独立设计的暖米白浅色 / 炭黑深色双套色板） -->
        <section v-else-if="activeTab === 'appearance'" class="panel-card">
          <h2>外观与主题</h2>
          <p class="panel-lead">
            浅色与深色均独立调校色板，支持跟随系统（<code>prefers-color-scheme</code>）或手动锁定，切换即时生效并自动保存至本地。
          </p>

          <div class="setting-block">
            <h3>主题模式</h3>
            <p class="hint">
              当前偏好：{{ themeMode === 'system' ? '跟随系统' : themeMode === 'dark' ? '深色模式' : '浅色模式' }}
              （实际生效：{{ resolvedTheme === 'dark' ? '深色模式' : '浅色模式' }}）
            </p>
            <ThemeModeSwitch variant="cards" />
          </div>

          <div class="setting-block">
            <h3>双套色板预览</h3>
            <div class="palette-grid">
              <div class="palette-card">
                <div class="palette-title">浅色模式 · 暖米白</div>
                <div class="swatch-row">
                  <span class="swatch-chip"><i style="background: #F6F4EF; border: 1px solid #E2DDD4" />背景 #F6F4EF</span>
                  <span class="swatch-chip"><i style="background: #FFFFFF; border: 1px solid #E2DDD4" />卡片 #FFFFFF</span>
                  <span class="swatch-chip"><i style="background: #D97758" />主色 #D97758</span>
                  <span class="swatch-chip"><i style="background: #FBE9E2; border: 1px solid #F0CFC4" />浅橙 #FBE9E2</span>
                </div>
              </div>
              <div class="palette-card">
                <div class="palette-title">深色模式 · 炭黑</div>
                <div class="swatch-row">
                  <span class="swatch-chip"><i style="background: #17181A; border: 1px solid #333438" />背景 #17181A</span>
                  <span class="swatch-chip"><i style="background: #1F2023; border: 1px solid #333438" />卡片 #1F2023</span>
                  <span class="swatch-chip"><i style="background: #E8896B" />主色 #E8896B</span>
                  <span class="swatch-chip"><i style="background: #3A2420; border: 1px solid #5C3730" />暗橙 #3A2420</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        <!-- Tab 4：AI 助手设置（仅 MEMBER+ 可见，VISITOR 完全隐藏） -->
        <section v-else-if="activeTab === 'ai' && auth.canUseAi" class="panel-card">
          <div class="ai-panel-head">
            <h2>AI 助手设置</h2>
            <span v-if="aiConfig?.apiKeyMasked" class="badge badge-mineral">已配置个人密钥 {{ aiConfig.apiKeyMasked }}</span>
            <span v-else class="badge badge-clay">双模式就绪</span>
          </div>
          <p class="panel-lead">配置站点通用限额模型或个人模型 API（BYOK），管理对话历史与近 30 天用量统计。</p>

          <div v-if="aiError" class="form-error">{{ aiError }}</div>
          <div v-if="aiTestMessage" class="ai-ok-box">{{ aiTestMessage }}</div>
          <LoadingState v-if="aiLoading && !aiConfig" />

          <template v-else>
            <div class="ai-notice">
              <strong>安全边界说明</strong>
              <p>个人模型 API Key 采用 AES-256-GCM 信封加密入库且仅脱敏展示；自定义 Base URL 强制 https:// 并经服务端 DNS/SSRF 防护拦截私网与云元数据地址。个人模型调用失败时不会静默消耗站点通用额度。</p>
            </div>

            <!-- 实时配额与模式概览 -->
            <div v-if="aiQuota" class="ai-mode-grid">
              <label class="ai-mode-card" :class="{ 'is-active': aiMode === 'general' }">
                <div class="ai-mode-title">
                  <strong>
                    <input v-model="aiMode" type="radio" value="general" name="ai-mode">
                    站点通用限额 API
                  </strong>
                  <span class="badge" :class="aiQuota.generalConfigured ? 'badge-mineral' : 'badge-gray'">
                    {{ aiQuota.generalConfigured ? (aiQuota.generalModel ?? '可用') : '站点未配置' }}
                  </span>
                </div>
                <p>支持日常站内知识库 RAG 问答，每日按角色分配调用次数与 Token 配额。</p>
                <div class="ai-mode-meta mono">
                  今日通用已用：{{ aiQuota.dailyCallUsed }}/{{ aiQuota.dailyCallLimit }} 次（剩余 {{ Math.max(0, aiQuota.dailyCallLimit - aiQuota.dailyCallUsed) }}） ·
                  {{ aiQuota.dailyTokenUsed.toLocaleString() }}/{{ aiQuota.dailyTokenLimit.toLocaleString() }} tokens
                  <span v-if="aiQuota.globalCircuitOpen" class="badge badge-error">全站通用熔断</span>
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
                <p>接入自有 OpenAI 兼容接口（百炼 / DeepSeek / OpenAI / Moonshot / 智谱等），不扣站点通用配额。</p>
                <div class="ai-mode-meta">
                  <div>{{ aiConfig?.configured ? `已配置模型：${aiConfig.model}（${aiConfig.apiKeyMasked}）` : '尚未配置个人密钥' }}</div>
                  <div class="mono">今日个人已用：{{ aiQuota.personalDailyCallUsed }}/{{ aiQuota.personalDailyCallLimit }} 次 · {{ aiQuota.personalDailyTokenUsed.toLocaleString() }} tokens</div>
                </div>
              </label>
            </div>

            <!-- 个人模型 API 表单 -->
            <form class="form-grid ai-config-form" @submit.prevent="saveAiConfig">
              <label class="prefs-toggle">
                <input v-model="aiEnabled" type="checkbox">
                <span class="prefs-toggle-track" aria-hidden="true" />
                <span class="prefs-toggle-text">启用个人模型 API（BYOK）</span>
              </label>

              <div class="two-col">
                <div class="field">
                  <label for="ai-provider">服务商预设模板</label>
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
                <label for="ai-baseurl">Base URL（需 https://，如 https://api.deepseek.com/v1）</label>
                <input id="ai-baseurl" v-model="aiBaseUrl" type="url" maxlength="500" placeholder="https://api.example.com/v1">
              </div>

              <div class="field">
                <label for="ai-apikey">API Key {{ aiConfig?.apiKeyMasked ? `（当前：${aiConfig.apiKeyMasked}，留空则保持不变）` : '（加密入库，仅脱敏展示）' }}</label>
                <input id="ai-apikey" v-model="aiApiKey" type="password" maxlength="500" autocomplete="off" :placeholder="aiConfig?.apiKeyMasked ? '留空保留原 Key，输入新值则覆盖' : 'sk-...'">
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
                <button class="btn btn-clay" type="submit" :disabled="aiSaving">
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
                <button v-if="aiConfig?.configured" class="btn btn-ghost" type="button" :disabled="aiSaving" @click="clearAiKey">
                  清除已存密钥
                </button>
              </div>
            </form>

            <!-- 近 30 天个人用量与历史清理 -->
            <div v-if="aiUsage" class="setting-block">
              <h3>近 30 天 AI 用量（通用与个人 BYOK 独立统计）</h3>
              <p class="hint mono">
                累计 {{ aiUsage.totalCalls }} 次 · {{ aiUsage.totalTokens.toLocaleString() }} tokens
              </p>
              <p class="hint mono">
                站点通用模型：{{ aiUsage.generalCalls }} 次（{{ aiUsage.generalTokens.toLocaleString() }} tokens） ·
                个人 BYOK：{{ aiUsage.personalCalls }} 次（{{ aiUsage.personalTokens.toLocaleString() }} tokens）
              </p>
              <p class="hint">清空对话历史仅删除聊天消息正文，已产生的用量账本与当日配额不会被清除。</p>
              <div class="form-actions">
                <RouterLink class="btn btn-secondary btn-sm" :to="{ name: 'ai-assistant' }">打开 AI 助手</RouterLink>
                <button class="btn btn-ghost btn-sm" type="button" @click="clearAiHistory">清空我的 AI 对话历史</button>
              </div>
            </div>
          </template>
        </section>
      </div>
    </div>
  </ContentLayout>
</template>

<style scoped>
.settings-shell {
  display: grid;
  grid-template-columns: 15.5rem minmax(0, 1fr);
  gap: clamp(1.25rem, 2.5vw, 2rem);
  align-items: start;
}

.settings-nav {
  position: sticky;
  top: 1.75rem;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.settings-tab-btn {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.2rem;
  width: 100%;
  text-align: left;
  padding: 0.8rem 0.95rem;
  border-radius: var(--br-12);
  border: var(--bw-sm) solid var(--border);
  background: var(--bg-raised);
  color: var(--ink-muted);
  transition: border-color var(--t-fast) var(--ease), background var(--t-fast) var(--ease), color var(--t-fast) var(--ease);
}

.settings-tab-btn strong {
  font-size: var(--fs-meta);
  font-weight: var(--fw-semibold);
  color: var(--ink);
}

.settings-tab-btn small {
  font-size: 0.75rem;
  color: var(--ink-faint);
  line-height: 1.4;
}

.settings-tab-btn:hover {
  border-color: var(--border-strong);
}

.settings-tab-btn.active {
  background: var(--tint-clay-bg);
  border-color: var(--tint-clay-bd);
}

.settings-tab-btn.active strong {
  color: var(--clay-dark);
}

.settings-panel {
  min-width: 0;
}

.panel-card {
  background: var(--bg-raised);
  border: var(--bw-sm) solid var(--border);
  border-radius: var(--br-16);
  padding: clamp(1.25rem, 2.5vw, 1.85rem);
}

.panel-card h2 {
  font-family: var(--font-sans);
  font-size: 1.35rem;
  font-weight: var(--fw-semibold);
}

.panel-lead {
  margin-top: 0.3rem;
  margin-bottom: 1.35rem;
  font-size: var(--fs-meta);
  color: var(--ink-muted);
}

.setting-block {
  padding-block: 1.25rem;
  border-top: var(--bw-sm) solid var(--border);
}

.setting-block h3 {
  font-family: var(--font-sans);
  font-size: 1.02rem;
  font-weight: var(--fw-semibold);
  margin-bottom: 0.45rem;
}

.setting-block .hint,
.security-group .hint {
  font-size: var(--fs-small);
  color: var(--ink-faint);
  margin-bottom: 0.75rem;
}

.avatar-upload-row {
  display: flex;
  align-items: center;
  gap: 1.25rem;
  flex-wrap: wrap;
}

.setting-form-narrow {
  max-width: 34rem;
  margin-top: 0.75rem;
}

.setting-form-narrow > .btn {
  justify-self: start;
}

.two-col {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1rem;
}

.social-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.55rem 1rem;
}

.pin-row {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  padding: 0.45rem 0.65rem;
  border: var(--bw-sm) solid var(--border);
  border-radius: var(--br-8);
  margin-bottom: 0.45rem;
  background: var(--bg-sunken);
}

.pinned-type {
  flex: none;
  padding: 0.1rem 0.45rem;
  border-radius: var(--br-4);
  font-size: 0.72rem;
  background: var(--bg-raised);
  border: var(--bw-sm) solid var(--border);
  color: var(--ink-muted);
}

.pin-title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--fs-meta);
}

.pin-actions {
  display: flex;
  gap: 0.25rem;
}

.btn-icon {
  width: 1.75rem;
  height: 1.75rem;
  border: var(--bw-sm) solid var(--border);
  border-radius: var(--br-6);
  background: var(--bg-raised);
  font-size: var(--fs-small);
  color: var(--ink-muted);
}

.btn-icon:disabled {
  opacity: 0.4;
  cursor: default;
}

.btn-icon-danger:hover {
  color: var(--error);
  border-color: var(--error);
}

.pin-add {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-top: 0.65rem;
}

.pin-add select {
  padding: 0.45rem 0.65rem;
  border: var(--bw-sm) solid var(--input-border);
  border-radius: var(--br-8);
  background: var(--input-bg);
  color: var(--text-primary);
  font-size: var(--fs-meta);
}

.palette-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.85rem;
}

.palette-card {
  padding: 0.9rem 1rem;
  border-radius: var(--br-12);
  border: var(--bw-sm) solid var(--border);
  background: var(--surface-subtle);
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

.palette-title {
  font-size: var(--fs-small);
  font-weight: var(--fw-semibold);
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
  padding: 0.22rem 0.55rem;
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

.security-group {
  border-top: var(--bw-sm) solid var(--border);
  padding-block: 1.15rem;
}

.security-group:last-child {
  padding-bottom: 0;
}

.security-group summary {
  cursor: pointer;
  font-weight: var(--fw-semibold);
  color: var(--ink);
}

.security-group[open] summary {
  margin-bottom: 0.75rem;
}

/* 通知开关 */
.prefs-toggle {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 0.75rem;
  cursor: pointer;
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
  width: 2.75rem;
  height: 1.55rem;
  border-radius: var(--br-12);
  border: var(--bw-sm) solid var(--border-strong);
  background: var(--bg-sunken);
  transition: background var(--t-fast) var(--ease), border-color var(--t-fast) var(--ease);
}

.prefs-toggle-track::after {
  content: '';
  position: absolute;
  top: 0.15rem;
  left: 0.15rem;
  width: 1.15rem;
  height: 1.15rem;
  border-radius: 50%;
  background: var(--toggle-knob);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.2);
  transition: transform var(--t-fast) var(--ease);
}

.prefs-toggle input:checked + .prefs-toggle-track {
  background: var(--clay);
  border-color: var(--clay);
}

.prefs-toggle input:checked + .prefs-toggle-track::after {
  transform: translateX(1.2rem);
}

.prefs-toggle-text {
  font-size: var(--fs-meta);
  font-weight: var(--fw-semibold);
  color: var(--ink-muted);
}

/* AI 助手设置占位区 */
.ai-panel-head {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.ai-notice {
  padding: 0.9rem 1.05rem;
  border-radius: var(--br-12);
  background: var(--tint-clay-bg);
  border: var(--bw-sm) solid var(--tint-clay-bd);
  margin-bottom: 1.25rem;
}

.ai-notice strong {
  display: block;
  font-size: var(--fs-meta);
  color: var(--clay-dark);
  margin-bottom: 0.25rem;
}

.ai-notice p {
  font-size: var(--fs-small);
  color: var(--ink-muted);
  line-height: 1.6;
}

.ai-mode-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.9rem;
  margin-bottom: 1.35rem;
}

.ai-mode-card {
  padding: 1rem 1.1rem;
  border-radius: var(--br-12);
  border: var(--bw-sm) solid var(--border);
  background: var(--bg-sunken);
}

.ai-mode-card.is-active {
  border-color: var(--tint-clay-bd);
  background: var(--bg-raised);
}

.ai-mode-title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  margin-bottom: 0.45rem;
}

.ai-mode-card p {
  font-size: var(--fs-small);
  color: var(--ink-muted);
  line-height: 1.55;
}

.ai-mode-meta {
  margin-top: 0.65rem;
  font-size: 0.75rem;
  color: var(--ink-faint);
}

.ai-ok-box {
  padding: 0.7rem 1rem;
  border-radius: var(--br-8);
  background: var(--tint-mineral-bg);
  border: var(--bw-sm) solid var(--tint-mineral-bd);
  color: var(--mineral);
  font-size: var(--fs-meta);
  margin-bottom: 1rem;
}

.ai-config-form {
  margin-bottom: 1.25rem;
}

@media (max-width: 820px) {
  .settings-shell {
    grid-template-columns: minmax(0, 1fr);
  }

  .settings-nav {
    position: static;
    flex-direction: row;
    overflow-x: auto;
    padding-bottom: 0.25rem;
  }

  .settings-tab-btn {
    flex: 0 0 auto;
    min-width: 9.5rem;
  }

  .settings-tab-btn small {
    display: none;
  }

  .two-col,
  .social-grid,
  .ai-mode-grid {
    grid-template-columns: 1fr;
  }
}
</style>
