import { describe, expect, it } from 'vitest'
import {
  getVisibleSettingsTabs,
  resolveSettingsTab,
  validateIdentifierBind,
  validatePasswordChange,
  validateProfileForm,
  validateUsernameHandle,
} from '../settings-validation'

describe('settings-validation', () => {
  it('VISITOR 隐藏 AI 助手 Tab，全角色均可见外观与主题 Tab，MEMBER 及以上可见 AI 助手 Tab', () => {
    const visitorTabs = getVisibleSettingsTabs('VISITOR').map((t) => t.key)
    expect(visitorTabs).toEqual(['profile', 'account', 'notifications', 'appearance'])
    expect(visitorTabs).not.toContain('ai')

    expect(resolveSettingsTab('ai', 'VISITOR')).toBe('profile')
    expect(resolveSettingsTab('appearance', 'VISITOR')).toBe('appearance')
    expect(resolveSettingsTab('account', 'VISITOR')).toBe('account')

    for (const role of ['MEMBER', 'ALUMNI', 'WHEEL', 'ADMIN'] as const) {
      const tabs = getVisibleSettingsTabs(role).map((t) => t.key)
      expect(tabs).toEqual(['profile', 'account', 'notifications', 'appearance', 'ai'])
      expect(resolveSettingsTab('ai', role)).toBe('ai')
      expect(resolveSettingsTab('appearance', role)).toBe('appearance')
    }
  })

  it('用户名 handle 校验规则', () => {
    expect(validateUsernameHandle('valid_user-01')).toBeNull()
    expect(validateUsernameHandle('a')).not.toBeNull()
    expect(validateUsernameHandle('bad name')).not.toBeNull()
    expect(validateUsernameHandle('中文用户名')).not.toBeNull()
  })

  it('个人资料表单校验覆盖长度与置顶上限', () => {
    expect(validateProfileForm({
      nickname: '小明',
      company: 'USTIL',
      location: '沈阳',
      link: 'example.com',
      socials: ['github.com/a'],
      skillTags: ['vue', 'ts'],
      readme: '# Hi',
      pinnedCount: 3,
    })).toBeNull()

    expect(validateProfileForm({
      nickname: '',
      company: '',
      location: '',
      link: '',
      socials: ['', '', '', '', 'a', 'b'],
      skillTags: [],
      readme: '',
      pinnedCount: 7,
    })).not.toBeNull()
  })

  it('修改密码与换绑标识校验规则完整', () => {
    expect(validatePasswordChange({
      currentPassword: '',
      newPassword: 'Abcd1234',
      newPasswordConfirm: 'Abcd1234',
      emailCode: '123456',
      hasEmail: false,
      captchaId: 'c1',
      captchaCode: 'abcd',
    })).toContain('未绑定邮箱')

    expect(validatePasswordChange({
      currentPassword: 'oldpass',
      newPassword: 'simpleonlylower',
      newPasswordConfirm: 'simpleonlylower',
      emailCode: '123456',
      hasEmail: true,
      captchaId: 'c1',
      captchaCode: 'abcd',
    })).toContain('至少两类')

    expect(validatePasswordChange({
      currentPassword: 'Abcd1234',
      newPassword: 'Abcd1234',
      newPasswordConfirm: 'Abcd1234',
      emailCode: '123456',
      hasEmail: true,
      captchaId: 'c1',
      captchaCode: 'abcd',
    })).toBeNull()

    expect(validateIdentifierBind({
      type: 'email',
      value: 'not-an-email',
      password: '123',
      emailCode: '123456',
      captchaId: 'c1',
      captchaCode: 'abcd',
    })).not.toBeNull()

    expect(validateIdentifierBind({
      type: 'phone',
      value: '13800138000',
      password: '123',
      emailCode: '',
      captchaId: 'c1',
      captchaCode: 'abcd',
    })).toBeNull()
  })
})
