<script setup lang="ts">
import { contentPathId } from '@/utils/content-path'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { describeError, isForbidden } from '@/api/error'
import { assignmentsApi } from '@/api/request'
import type { AssignmentItem, AttachmentView, SubmissionView } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { useToastStore } from '@/stores/toast'
import { formatCountdown, formatDateTime, formatSize, roleLabel, timeAgo } from '@/utils/format'
import { downloadAttachmentFile } from '@/utils/download'
import { NOTE_MAX } from '@/utils/limits'
import { SUBMIT_EXTENSIONS } from '@/utils/upload'
import AppAvatar from '@/components/AppAvatar.vue'
import BasePagination from '@/components/BasePagination.vue'
import ConfirmModal from '@/components/ConfirmModal.vue'
import ContextRailCard from '@/components/layout/ContextRailCard.vue'
import ContentLayout from '@/components/layout/ContentLayout.vue'
import EmptyState from '@/components/EmptyState.vue'
import FileUploader from '@/components/FileUploader.vue'
import LoadingState from '@/components/LoadingState.vue'
import MarkdownBody from '@/components/MarkdownBody.vue'
import StatusBadge from '@/components/StatusBadge.vue'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const toast = useToastStore()

const assignment = ref<AssignmentItem | null>(null)
const loading = ref(true)
const error = ref('')
const note = ref('')

const submissions = ref<SubmissionView[]>([])
const submissionTotal = ref(0)
const submissionPage = ref(1)
const submissionPageSize = 10

const now = ref(Date.now())
let timer: number | undefined

const assignmentId = computed(() => String(route.params.id))

const isPublisher = computed(
  () => auth.user !== null && assignment.value?.publisher.id === auth.user.id,
)
/** 入口显隐仅为体验优化，权限以后端为准 */
const canViewSubmissions = computed(() => auth.isAdmin || (auth.canManageContent && isPublisher.value))
/** 编辑入口：发布者或 ADMIN 且角色属于 ALUMNI / WHEEL / ADMIN（与后端 PATCH 权限一致） */
const canEdit = computed(() => (isPublisher.value || auth.isAdmin) && auth.canManageContent)
/** 软删除作业：WHEEL/ADMIN（显隐为体验优化，权限以后端为准） */
const canDelete = computed(() => auth.canAccessAdmin)

const confirmDelete = ref(false)
const deleting = ref(false)

async function removeAssignment(): Promise<void> {
  if (deleting.value || !assignment.value) return
  deleting.value = true
  try {
    await assignmentsApi.remove(assignment.value.id)
    toast.show('作业已删除，可在后台回收站恢复')
    await router.push({ name: 'assignments' })
  } catch (err) {
    toast.show(describeError(err))
  } finally {
    deleting.value = false
    confirmDelete.value = false
  }
}

async function download(attachment: AttachmentView): Promise<void> {
  try {
    await downloadAttachmentFile(attachment.id, attachment.originalName)
  } catch (err) {
    toast.show(describeError(err))
  }
}

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    assignment.value = await assignmentsApi.get(assignmentId.value)
    // 旧 id 链接 → 301 到 slug 规范地址
    if (assignment.value && route.params.id !== contentPathId(assignment.value)) {
      void router.replace({ name: 'assignment-detail', params: { id: contentPathId(assignment.value) } })
    }
  } catch (err) {
    if (isForbidden(err)) {
      void router.push({ name: 'forbidden' })
      return
    }
    error.value = describeError(err)
  } finally {
    loading.value = false
  }
}

async function loadSubmissions(): Promise<void> {
  if (!canViewSubmissions.value || !assignment.value) return
  try {
    const result = await assignmentsApi.submissions(assignment.value.id, {
      page: submissionPage.value,
      pageSize: submissionPageSize,
    })
    submissions.value = result.items
    submissionTotal.value = result.total
    submissionPage.value = result.page
  } catch (err) {
    if (isForbidden(err)) {
      void router.push({ name: 'forbidden' })
      return
    }
    toast.show(describeError(err))
  }
}

/** 上传实现：file 必填、note 选填；成功后刷新提交状态 */
async function submitFile(file: File, onProgress: (percent: number) => void): Promise<void> {
  if (!assignment.value) return
  await assignmentsApi.submit(
    assignment.value.id,
    file,
    note.value.trim() || undefined,
    onProgress,
  )
  toast.show('作业已提交')
  note.value = ''
  await load()
  if (canViewSubmissions.value) {
    submissionPage.value = 1
    await loadSubmissions()
  }
}

function changeSubmissionPage(next: number): void {
  submissionPage.value = next
  void loadSubmissions()
}

/** 完整加载：详情 + 学生提交（供首载与重试共用） */
async function reload(): Promise<void> {
  await load()
  await loadSubmissions()
}

onMounted(() => {
  timer = window.setInterval(() => {
    now.value = Date.now()
  }, 60_000)
  void reload()
})

onBeforeUnmount(() => {
  if (timer !== undefined) window.clearInterval(timer)
})
</script>

<template>
  <ContentLayout v-if="assignment" variant="detail">
    <article class="thread assignment-detail">
      <nav class="crumbs" aria-label="面包屑">
        <RouterLink :to="{ name: 'home' }">首页</RouterLink>
        <span>/</span>
        <RouterLink :to="{ name: 'assignments' }">作业</RouterLink>
        <span>/</span>
        <span>详情</span>
      </nav>

      <div class="thread-head detail-prose-limit">
        <div class="tc-top">
          <StatusBadge kind="assignment" :value="assignment.state" />
          <span v-if="assignment.canSubmit" class="tag tag-cat" data-tone="cactus">可提交</span>
          <span v-else class="tag tag-hash">不可提交</span>
        </div>
        <h1>{{ assignment.title }}</h1>
        <div class="meta-rows">
          <span>
            <span class="k">发布者</span>
            <RouterLink class="v inline-user" :to="{ name: 'user-profile', params: { id: assignment.publisher.username } }">
              {{ assignment.publisher.nickname }}（{{ roleLabel(assignment.publisher.role) }}）
            </RouterLink>
          </span>
          <span>
            <span class="k">开始</span>
            <span class="v">{{ formatDateTime(assignment.startAt) }}</span>
          </span>
          <span>
            <span class="k">截止</span>
            <span class="v">{{ formatDateTime(assignment.deadlineAt) }}</span>
          </span>
          <!-- 倒计时仅展示，能否提交以 canSubmit 为准 -->
          <span class="countdown" :class="{ ended: assignment.state !== 'OPEN' }">
            {{ assignment.state === 'NOT_STARTED' ? '尚未开始' : formatCountdown(assignment.deadlineAt, now) }}
          </span>
        </div>
      </div>

      <div class="post-block">
        <div class="detail-prose-limit">
          <MarkdownBody class="pb-body" :content="assignment.description" />
        </div>
        <div v-if="canEdit || canDelete" class="pb-actions">
          <RouterLink
            v-if="canEdit"
            class="btn btn-secondary"
            :to="{ name: 'assignment-edit', params: { id: contentPathId(assignment) } }"
          >
            编辑
          </RouterLink>
          <button
            v-if="canDelete"
            class="btn btn-danger"
            type="button"
            :disabled="deleting"
            @click="confirmDelete = true"
          >
            删除
          </button>
        </div>
      </div>

      <section class="composer">
        <h2 class="submit-head">提交作业</h2>

        <EmptyState
          v-if="!assignment.canSubmit"
          title="当前不可提交"
          hint="是否可提交由服务器判定，请等待开放或已截止。"
        />

        <template v-else>
          <div class="field note-field">
            <label for="submit-note">备注（可选）</label>
            <textarea
              id="submit-note"
              v-model="note"
              class="note-input"
              :maxlength="NOTE_MAX"
              placeholder="想让发布者了解的内容，例如运行方式、未完成的部分"
            />
          </div>
          <FileUploader
            :extensions="SUBMIT_EXTENSIONS"
            :upload="submitFile"
            button-text="选择作业文件"
          />
        </template>

        <div v-if="assignment.mySubmission" class="post-block mine-block">
          <h3 class="mine-title">我的提交</h3>
          <div class="meta-rows">
            <span>
              <span class="k">文件</span>
              <a class="v file-link" :href="assignment.mySubmission.attachment.url" @click.prevent="download(assignment.mySubmission.attachment)">
                {{ assignment.mySubmission.attachment.originalName }}
              </a>
              （{{ formatSize(assignment.mySubmission.attachment.size) }}）
            </span>
            <span>
              <span class="k">提交时间</span>
              <span class="v">{{ formatDateTime(assignment.mySubmission.createdAt) }}</span>
            </span>
          </div>
          <p v-if="assignment.mySubmission.note" class="mine-note">
            备注：{{ assignment.mySubmission.note }}
          </p>
        </div>
      </section>

      <!-- 查看提交：仅该作业发布者或管理员（显隐为体验优化，权限以后端为准） -->
      <section v-if="canViewSubmissions" class="replies">
        <div class="replies-head">
          <h2>学生提交（{{ submissionTotal }}）</h2>
        </div>
        <EmptyState v-if="submissions.length === 0" title="还没有提交" />
        <div v-for="(item, index) in submissions" :key="item.id" class="reply">
          <div class="r-head">
            <AppAvatar
              :nickname="item.submitter.nickname"
              :avatar-url="item.submitter.avatarUrl"
              :user-id="item.submitter.id"
            />
            <RouterLink class="r-name" :to="{ name: 'user-profile', params: { id: item.submitter.username } }">
              {{ item.submitter.nickname }}
            </RouterLink>
            <span class="r-time">{{ timeAgo(item.createdAt) }}</span>
            <span class="r-floor">#{{ index + 1 }}</span>
          </div>
          <div class="r-body">
            <p>
              附件：
              <a class="file-link" :href="item.attachment.url" @click.prevent="download(item.attachment)">
                {{ item.attachment.originalName }}
              </a>
              （{{ formatSize(item.attachment.size) }}）
            </p>
            <p v-if="item.note">备注：{{ item.note }}</p>
          </div>
        </div>
        <BasePagination
          v-if="submissionTotal > submissionPageSize"
          :page="submissionPage"
          :page-size="submissionPageSize"
          :total="submissionTotal"
          @change="changeSubmissionPage"
        />
      </section>
    </article>

    <template #aside>
      <!-- 截止时间与提交状态摘要卡 -->
      <ContextRailCard title="截止与提交状态">
        <dl class="status-dl">
          <div class="status-dl-row">
            <dt>窗口状态</dt>
            <dd><StatusBadge kind="assignment" :value="assignment.state" /></dd>
          </div>
          <div class="status-dl-row">
            <dt>能否提交</dt>
            <dd>
              <span class="badge" :class="assignment.canSubmit ? 'badge-mineral' : 'badge-gray'">
                {{ assignment.canSubmit ? '允许提交' : '不可提交' }}
              </span>
            </dd>
          </div>
          <div class="status-dl-row">
            <dt>剩余时间</dt>
            <dd class="mono">
              {{ assignment.state === 'NOT_STARTED' ? '尚未开始' : formatCountdown(assignment.deadlineAt, now) }}
            </dd>
          </div>
          <div class="status-dl-row">
            <dt>截止时间</dt>
            <dd>{{ formatDateTime(assignment.deadlineAt) }}</dd>
          </div>
          <div class="status-dl-row">
            <dt>我的状态</dt>
            <dd>
              <span class="badge" :class="assignment.mySubmission ? 'badge-sky' : 'badge-clay'">
                {{ assignment.mySubmission ? '已提交' : '未提交' }}
              </span>
            </dd>
          </div>
        </dl>

        <div v-if="assignment.mySubmission" class="rail-mine">
          <span class="rail-mine-label">已提交附件</span>
          <a class="file-link" :href="assignment.mySubmission.attachment.url" @click.prevent="download(assignment.mySubmission.attachment)">
            {{ assignment.mySubmission.attachment.originalName }}
          </a>
          <small>{{ formatDateTime(assignment.mySubmission.createdAt) }}</small>
        </div>

        <div v-if="auth.canViewAssignments" class="rail-foot">
          <RouterLink class="btn btn-secondary btn-sm rail-full" :to="{ name: 'my-submissions' }">
            我的全部作业提交 →
          </RouterLink>
        </div>
      </ContextRailCard>

      <ContextRailCard title="发布者">
        <RouterLink class="author-card" :to="{ name: 'user-profile', params: { id: assignment.publisher.username } }">
          <AppAvatar
            :nickname="assignment.publisher.nickname"
            :avatar-url="assignment.publisher.avatarUrl"
            :user-id="assignment.publisher.id"
            size="lg"
          />
          <div class="author-meta">
            <strong>{{ assignment.publisher.nickname }}</strong>
            <span>{{ roleLabel(assignment.publisher.role) }}</span>
          </div>
        </RouterLink>
      </ContextRailCard>
    </template>
  </ContentLayout>

  <div v-else class="container thread">
    <LoadingState v-if="loading" class="state-gap" />
    <EmptyState v-else-if="error" title="加载失败" :hint="error">
      <button class="btn btn-sm btn-secondary" type="button" @click="reload">重试</button>
    </EmptyState>
    <EmptyState v-else title="作业不存在" hint="它可能已被删除。" />
  </div>

  <ConfirmModal
    v-if="confirmDelete"
    title="确认删除作业？"
    message="作业将隐藏（他人提交一并不可见），可在后台回收站恢复。"
    confirm-text="删除"
    :busy="deleting"
    @confirm="removeAssignment"
    @cancel="confirmDelete = false"
  />
</template>

<style scoped>
.assignment-detail {
  padding-block: 0;
}

.detail-prose-limit {
  max-width: 78ch;
}

.submit-head {
  font-size: 1.25rem;
  margin-bottom: 0.85rem;
}

.note-field {
  margin-bottom: 1rem;
}

.note-input {
  min-height: 5.5rem;
}

.mine-block {
  margin-top: 1.25rem;
}

.mine-title {
  font-family: var(--font-sans);
  font-size: var(--fs-small);
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--ink-faint);
}

.mine-note {
  margin-top: 0.65rem;
  color: var(--ink-muted);
}

.file-link {
  color: var(--clay-dark);
  text-decoration: underline;
  text-underline-offset: 3px;
  overflow-wrap: anywhere;
}

.reply .r-head {
  flex-wrap: wrap;
}

.reply .r-name {
  overflow-wrap: anywhere;
}

.state-gap {
  margin-top: 3rem;
}

.status-dl {
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.status-dl-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.65rem;
  font-size: var(--fs-meta);
}

.status-dl-row dt {
  color: var(--ink-faint);
}

.status-dl-row dd {
  margin: 0;
  color: var(--ink);
  text-align: right;
}

.rail-mine {
  margin-top: 0.9rem;
  padding-top: 0.8rem;
  border-top: var(--bw-sm) solid var(--border);
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  font-size: var(--fs-small);
}

.rail-mine-label {
  color: var(--ink-faint);
}

.rail-mine small {
  color: var(--ink-faint);
}

.rail-foot {
  margin-top: 0.9rem;
}

.rail-full {
  width: 100%;
}

.author-card {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.45rem;
  border-radius: var(--br-12);
}

.author-card:hover {
  background: var(--bg-sunken);
}

.author-meta {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.author-meta strong {
  font-size: var(--fs-meta);
  color: var(--ink);
}

.author-meta span {
  font-size: var(--fs-small);
  color: var(--ink-faint);
}

@media (max-width: 820px) {
  .btn-sm {
    min-height: 2.5rem;
  }
}
</style>
