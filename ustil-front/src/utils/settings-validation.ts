/* 账号与设置中心（/settings）纯校验逻辑与 Tab 门禁（便于单测） */

import type { Role } from '@/api/types'
import {
  PASSWORD_MAX,
  PASSWORD_MIN,
  README_MAX,
  checkCompany,
  checkEmail,
  checkLink,
  checkLocation,
  checkNickname,
  checkPassword,
  checkPhone,
  checkSocials,
  checkTags,
} from './limits'

export type SettingsTabKey = 'profile' | 'account' | 'notifications' | 'appearance' | 'ai'

export interface SettingsTabDef {
  key: SettingsTabKey
  label: string
  description: string
  visible: boolean
}

/** 计算当前用户可见的设置 Tab 列表（v13.0 已拍板：VISITOR 完全隐藏 AI 助手 Tab） */
export function getVisibleSettingsTabs(role: Role | null): SettingsTabDef[] {
  const canUseAi = role !== null && role !== 'VISITOR'
  const all: SettingsTabDef[] = [
    { key: 'profile', label: '个人资料与主页', description: '昵称、头像、社交链接、README 与置顶', visible: true },
    { key: 'account', label: '账号与安全', description: '修改密码、绑定邮箱手机、邀请码转正', visible: true },
    { key: 'notifications', label: '通知偏好', description: '通知邮件开关与提醒设置', visible: true },
    { key: 'appearance', label: '外观与主题', description: '浅色 / 深色 / 跟随系统双模式切换', visible: true },
    { key: 'ai', label: 'AI 助手', description: '通用限额 API 与个人模型 BYOK 配置', visible: canUseAi },
  ]
  return all.filter((tab) => tab.visible)
}

/** 校验 URL ?tab= 参数在当前角色下是否合法可见，不合法时回退 'profile' */
export function resolveSettingsTab(raw: unknown, role: Role | null): SettingsTabKey {
  const allowed = new Set(getVisibleSettingsTabs(role).map((t) => t.key))
  if (typeof raw === 'string' && allowed.has(raw as SettingsTabKey)) {
    return raw as SettingsTabKey
  }
  return 'profile'
}

/** 用户名（handle）校验：2-32 位字母、数字、- 或 _ */
export function validateUsernameHandle(raw: string): string | null {
  const value = raw.trim()
  if (!/^[A-Za-z0-9_-]{2,32}$/.test(value)) {
    return '用户名需为 2-32 位字母、数字、- 或 _'
  }
  return null
}

export interface ProfileFormInput {
  nickname: string
  company: string
  location: string
  link: string
  socials: string[]
  skillTags: string[]
  readme: string
  pinnedCount: number
}

/** 个人资料与主页表单校验（返回首个错误文案，通过返回 null） */
export function validateProfileForm(input: ProfileFormInput): string | null {
  const problems = [
    checkNickname(input.nickname),
    checkCompany(input.company),
    checkLocation(input.location),
    checkLink(input.link),
    checkSocials(input.socials),
    checkTags(input.skillTags),
  ]
  for (const p of problems) {
    if (p !== null) return p
  }
  if (input.readme.length > README_MAX) {
    return `个人介绍不能超过 ${README_MAX} 个字符`
  }
  if (input.pinnedCount > 6) {
    return '置顶内容不能超过 6 项'
  }
  return null
}

export interface PasswordChangeInput {
  currentPassword: string
  newPassword: string
  newPasswordConfirm: string
  emailCode: string
  hasEmail: boolean
  captchaId: string
  captchaCode: string
}

/** 修改密码表单校验（返回首个错误文案，通过返回 null） */
export function validatePasswordChange(input: PasswordChangeInput): string | null {
  if (!input.hasEmail) {
    return '该账号未绑定邮箱，请先绑定邮箱后再修改密码'
  }
  if (!input.currentPassword) {
    return '请输入当前密码'
  }
  const pwProblem = checkPassword(input.newPassword)
  if (pwProblem) return pwProblem
  if (input.newPassword.length < PASSWORD_MIN || input.newPassword.length > PASSWORD_MAX) {
    return `密码长度需为 ${PASSWORD_MIN}-${PASSWORD_MAX} 个字符`
  }
  if (input.newPassword !== input.newPasswordConfirm) {
    return '两次输入的新密码不一致'
  }
  if (!input.emailCode.trim()) {
    return '请填写邮箱验证码'
  }
  if (!input.captchaId || !input.captchaCode.trim()) {
    return '请完成图形验证码校验'
  }
  return null
}

export interface IdentifierBindInput {
  type: 'email' | 'phone'
  value: string
  password: string
  emailCode: string
  captchaId: string
  captchaCode: string
}

/** 换绑邮箱 / 绑定手机号表单校验（返回首个错误文案，通过返回 null） */
export function validateIdentifierBind(input: IdentifierBindInput): string | null {
  const valueProblem = input.type === 'email' ? checkEmail(input.value) : checkPhone(input.value)
  if (valueProblem) return valueProblem
  if (input.type === 'email' && !input.emailCode.trim()) {
    return '请填写邮箱验证码'
  }
  if (!input.password) {
    return '请输入当前密码以验证身份'
  }
  if (!input.captchaId || !input.captchaCode.trim()) {
    return '请完成确认修改前的安全校验'
  }
  return null
}
