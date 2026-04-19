import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

type ThreadNode = {
  id: string;
  parentId: string | null;
  userName: string;
  email: string;
  homepage: string;
  sanitizedHtml: string;
  isExpanded: boolean;
  shouldClamp: boolean;
  createdAtUtc: string;
  attachmentUrl: string | null;
  attachmentContentType: string | null;
  attachmentOriginalName: string | null;
  isRepliesOpen: boolean;
  isRepliesLoading: boolean;
  isReplyFormOpen: boolean;
  isReplySubmitting: boolean;
  replyDraft: string;
  replyMessage: string;
  replyAttachment: File | null;
  replyAttachmentName: string;
  replyAttachmentError: string;
  replies: ThreadNode[];
};

type CommentApiModel = {
  id: string;
  parentId: string | null;
  userName: string;
  email: string;
  homepage: string | null;
  sanitizedHtml: string;
  createdAtUtc: string;
  attachmentUrl?: string | null;
  attachmentContentType?: string | null;
  attachmentOriginalName?: string | null;
};

type PagedResponse<T> = {
  items: T[];
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
};

type CaptchaApiResponse = {
  captchaId: string;
  imageBase64: string;
};

type ComposerErrors = {
  userName: string;
  email: string;
  homepage: string;
  rawText: string;
};

type LightboxState = {
  isOpen: boolean;
  type: 'image' | 'text' | null;
  title: string;
  url: string;
  textContent: string;
  isLoading: boolean;
};

type CaptchaModalState = {
  isOpen: boolean;
  code: string;
  error: string;
  isSubmitting: boolean;
};

type PendingSubmission = {
  kind: 'root' | 'reply';
  nodeId: string | null;
};

@Component({
  selector: 'app-root',
  imports: [CommonModule, FormsModule],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly runtimeOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'http://localhost:4200';
  private readonly productionBackendUrl =
    'https://spacommentsapp-afaba0e3cmhhe3c2.swedencentral-01.azurewebsites.net';
  private readonly backendBaseUrl =
    this.runtimeOrigin.includes('localhost:4200')
      ? 'http://localhost:5165'
      : this.productionBackendUrl;
  private readonly apiUrl = `${this.backendBaseUrl}/api/comments`;
  private readonly captchaApiUrl = `${this.backendBaseUrl}/api/captcha`;
  private readonly fileBaseUrl = this.backendBaseUrl;
  private readonly credentialsStorageKey = 'comments-app.credentials';

  protected readonly sortOptions = [
    { value: 'createdAt-desc', label: 'Newest first' },
    { value: 'createdAt-asc', label: 'Oldest first' },
    { value: 'userName-asc', label: 'User name A-Z' },
    { value: 'email-asc', label: 'Email A-Z' },
  ];

  protected selectedSort = 'createdAt-desc';
  protected isLoading = signal(false);
  protected errorMessage = signal('');
  protected isSubmitting = signal(false);
  protected submitMessage = signal('');
  protected currentPage = signal(1);
  protected readonly pageSize = 25;
  protected totalCount = signal(0);
  protected totalPages = signal(0);
  protected captchaId = signal('');
  protected captchaImageUrl = signal('');
  protected isCaptchaLoading = signal(false);
  protected captchaModal = signal<CaptchaModalState>({
    isOpen: false,
    code: '',
    error: '',
    isSubmitting: false,
  });
  protected pendingSubmission = signal<PendingSubmission | null>(null);
  protected credentialsMessage = signal('');
  protected lightbox = signal<LightboxState>({
    isOpen: false,
    type: null,
    title: '',
    url: '',
    textContent: '',
    isLoading: false,
  });
  protected formErrors = signal<ComposerErrors>({
    userName: '',
    email: '',
    homepage: '',
    rawText: '',
  });

  protected draft = {
    userName: '',
    email: '',
    homepage: '',
    attachment: null as File | null,
    attachmentName: '',
    attachmentError: '',
    rawText: '',
  };

  protected comments = signal<ThreadNode[]>([]);

  ngOnInit(): void {
    this.loadStoredCredentials();
    this.loadComments();
  }

  protected onSortChange(): void {
    this.currentPage.set(1);
    this.loadComments();
  }

  protected goToPage(page: number): void {
    if (page < 1 || page > this.totalPages() || page === this.currentPage()) {
      return;
    }

    this.currentPage.set(page);
    document.getElementById('comments-feed')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    this.loadComments();
  }

  protected get pageNumbers(): number[] {
    return Array.from({ length: this.totalPages() }, (_, index) => index + 1);
  }

  protected refreshCaptcha(): void {
    this.loadCaptcha();
  }

  protected onCaptchaCodeChange(value: string): void {
    this.captchaModal.update((state) => ({
      ...state,
      code: value,
    }));
  }

  protected saveCredentials(): void {
    if (!this.validateSharedFormFields()) {
      this.credentialsMessage.set('Fix author fields before saving.');
      return;
    }

    localStorage.setItem(
      this.credentialsStorageKey,
      JSON.stringify({
        userName: this.draft.userName.trim(),
        email: this.draft.email.trim(),
        homepage: this.draft.homepage.trim(),
      }),
    );

    this.credentialsMessage.set('Credentials saved in browser.');
  }

  protected openAttachment(node: ThreadNode): void {
    if (!node.attachmentUrl || !node.attachmentContentType) {
      return;
    }

    if (node.attachmentContentType.startsWith('image/')) {
      this.lightbox.set({
        isOpen: true,
        type: 'image',
        title: node.attachmentOriginalName || 'Image preview',
        url: node.attachmentUrl,
        textContent: '',
        isLoading: false,
      });

      return;
    }

    this.lightbox.set({
      isOpen: true,
      type: 'text',
      title: node.attachmentOriginalName || 'Text preview',
      url: node.attachmentUrl,
      textContent: '',
      isLoading: true,
    });

    this.http.get(node.attachmentUrl, { responseType: 'text' }).subscribe({
      next: (content) => {
        this.lightbox.update((state) => ({
          ...state,
          textContent: content,
          isLoading: false,
        }));
      },
      error: () => {
        this.lightbox.update((state) => ({
          ...state,
          textContent: 'Could not load file preview.',
          isLoading: false,
        }));
      },
    });
  }

  protected closeLightbox(): void {
    this.lightbox.set({
      isOpen: false,
      type: null,
      title: '',
      url: '',
      textContent: '',
      isLoading: false,
    });
  }

  protected toggleCommentExpansion(nodeId: string): void {
    this.updateNode(nodeId, (node) => ({
      ...node,
      isExpanded: !node.isExpanded,
    }));
  }

  protected applyRootTag(textarea: HTMLTextAreaElement, tag: 'i' | 'strong' | 'code' | 'a'): void {
    const result = this.applyTagToValue(this.draft.rawText, textarea, tag);
    this.draft.rawText = result.text;
    this.restoreTextareaSelection(textarea, result.start, result.end);
  }

  protected applyReplyTag(
    nodeId: string,
    textarea: HTMLTextAreaElement,
    tag: 'i' | 'strong' | 'code' | 'a',
  ): void {
    const currentNode = this.findNodeById(this.comments(), nodeId);

    if (!currentNode) {
      return;
    }

    const result = this.applyTagToValue(currentNode.replyDraft, textarea, tag);

    this.updateNode(nodeId, (node) => ({
      ...node,
      replyDraft: result.text,
    }));

    this.restoreTextareaSelection(textarea, result.start, result.end);
  }

  protected onRootAttachmentChange(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    const validationError = this.validateAttachment(file);

    if (validationError) {
      this.draft.attachment = null;
      this.draft.attachmentName = '';
      this.draft.attachmentError = validationError;
      input.value = '';
      return;
    }

    this.draft.attachment = file;
    this.draft.attachmentName = file?.name ?? '';
    this.draft.attachmentError = '';
  }

  protected onReplyAttachmentChange(event: Event, nodeId: string): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    const validationError = this.validateAttachment(file);

    if (validationError) {
      this.updateNode(nodeId, (node) => ({
        ...node,
        replyAttachment: null,
        replyAttachmentName: '',
        replyAttachmentError: validationError,
      }));
      input.value = '';
      return;
    }

    this.updateNode(nodeId, (node) => ({
      ...node,
      replyAttachment: file,
      replyAttachmentName: file?.name ?? '',
      replyAttachmentError: '',
    }));
  }

  protected submitComment(): void {
    if (!this.validateRootForm()) {
      this.submitMessage.set('Fix validation errors before sending.');
      return;
    }

    if (this.draft.attachmentError) {
      this.submitMessage.set('Fix attachment issues before sending.');
      return;
    }

    this.submitMessage.set('');
    this.openCaptchaModal({ kind: 'root', nodeId: null });
  }

  protected toggleReplies(nodeId: string): void {
    const currentNode = this.findNodeById(this.comments(), nodeId);

    if (!currentNode) {
      return;
    }

    if (currentNode.isRepliesOpen) {
      this.updateNode(nodeId, (node) => ({ ...node, isRepliesOpen: false }));
      return;
    }

    if (currentNode.replies.length > 0) {
      this.updateNode(nodeId, (node) => ({ ...node, isRepliesOpen: true }));
      return;
    }

    this.updateNode(nodeId, (node) => ({
      ...node,
      isRepliesOpen: true,
      isRepliesLoading: true,
    }));

    this.loadReplies(nodeId);
  }

  protected toggleReplyForm(nodeId: string): void {
    this.updateNode(nodeId, (node) => ({
      ...node,
      isRepliesOpen: true,
      isReplyFormOpen: !node.isReplyFormOpen,
      replyMessage: '',
    }));
  }

  protected submitReply(nodeId: string): void {
    const currentNode = this.findNodeById(this.comments(), nodeId);

    if (!currentNode) {
      return;
    }

    if (
      !this.validateSharedFormFields() ||
      !currentNode.replyDraft.trim()
    ) {
      this.updateNode(nodeId, (node) => ({
        ...node,
        isReplyFormOpen: true,
        replyMessage: !currentNode.replyDraft.trim()
          ? 'Reply text is required.'
          : 'Fix validation errors in the top form before sending.',
      }));
      return;
    }

    if (currentNode.replyAttachmentError) {
      this.updateNode(nodeId, (node) => ({
        ...node,
        replyMessage: 'Fix attachment issues before sending.',
      }));
      return;
    }

    this.updateNode(nodeId, (node) => ({
      ...node,
      replyMessage: '',
    }));

    this.openCaptchaModal({ kind: 'reply', nodeId });
  }

  protected closeCaptchaModal(): void {
    this.captchaModal.set({
      isOpen: false,
      code: '',
      error: '',
      isSubmitting: false,
    });
    this.pendingSubmission.set(null);
  }

  protected confirmCaptchaSubmission(): void {
    const pendingSubmission = this.pendingSubmission();

    if (!pendingSubmission) {
      return;
    }

    const captchaCode = this.captchaModal().code.trim();

    if (!captchaCode) {
      this.captchaModal.update((state) => ({
        ...state,
        error: 'Enter captcha code.',
      }));
      return;
    }

    const submissionInput = this.buildPendingSubmissionInput(pendingSubmission, captchaCode);

    if (!submissionInput) {
      this.captchaModal.update((state) => ({
        ...state,
        error: 'Could not prepare comment payload.',
      }));
      return;
    }

    this.captchaModal.update((state) => ({
      ...state,
      isSubmitting: true,
      error: '',
    }));

    if (pendingSubmission.kind === 'root') {
      this.isSubmitting.set(true);
    } else if (pendingSubmission.nodeId) {
      this.updateNode(pendingSubmission.nodeId, (node) => ({
        ...node,
        isReplySubmitting: true,
      }));
    }

    const formData = this.buildCommentFormData(submissionInput);

    this.http.post<CommentApiModel>(this.apiUrl, formData).subscribe({
      next: () => {
        if (pendingSubmission.kind === 'root') {
          this.handleRootSubmitSuccess();
        } else if (pendingSubmission.nodeId) {
          this.handleReplySubmitSuccess(pendingSubmission.nodeId);
        }

        this.closeCaptchaModal();
      },
      error: (error) => {
        if (pendingSubmission.kind === 'root') {
          this.isSubmitting.set(false);
          this.submitMessage.set('Could not create comment.');
        } else if (pendingSubmission.nodeId) {
          this.updateNode(pendingSubmission.nodeId, (node) => ({
            ...node,
            isReplySubmitting: false,
            isReplyFormOpen: true,
            replyMessage: 'Could not create reply.',
          }));
        }

        this.captchaModal.update((state) => ({
          ...state,
          isSubmitting: false,
          error: error?.error?.message || 'Captcha check failed. Try again.',
          code: '',
        }));
        this.loadCaptcha();
      },
    });
  }

  private buildCommentFormData(input: {
    parentId: string | null;
    rawText: string;
    attachment: File | null;
    captchaCode: string;
  }): FormData {
    const formData = new FormData();

    if (input.parentId) {
      formData.append('ParentId', input.parentId);
    }

    formData.append('UserName', this.draft.userName.trim());
    formData.append('Email', this.draft.email.trim());
    formData.append('HomePage', this.draft.homepage.trim());
    formData.append('RawText', input.rawText);
    formData.append('CaptchaId', this.captchaId());
    formData.append('CaptchaCode', input.captchaCode);

    if (input.attachment) {
      formData.append('Attachment', input.attachment);
    }

    return formData;
  }

  private validateAttachment(file: File | null): string {
    if (!file) {
      return '';
    }

    const allowedImageTypes = ['image/jpeg', 'image/png', 'image/gif'];
    const isTxt = file.type === 'text/plain';
    const isImage = allowedImageTypes.includes(file.type);

    if (!isImage && !isTxt) {
      return 'Allowed file types: JPG, PNG, GIF or TXT.';
    }

    if (isTxt && file.size > 100 * 1024) {
      return 'TXT file must be smaller than 100 KB.';
    }

    return '';
  }

  private validateRootForm(): boolean {
    const sharedIsValid = this.validateSharedFormFields();
    const errors = this.formErrors();
    const rawText = this.draft.rawText.trim();

    this.formErrors.set({
      ...errors,
      rawText: rawText ? '' : 'Comment text is required.',
    });

    return sharedIsValid && !!rawText;
  }

  private validateSharedFormFields(): boolean {
    const nextErrors: ComposerErrors = {
      userName: '',
      email: '',
      homepage: '',
      rawText: this.formErrors().rawText,
    };

    const userName = this.draft.userName.trim();
    const email = this.draft.email.trim();
    const homepage = this.draft.homepage.trim();
    if (!userName) {
      nextErrors.userName = 'User name is required.';
    } else if (!/^[A-Za-z0-9]+$/.test(userName)) {
      nextErrors.userName = 'Use only Latin letters and digits.';
    }

    if (!email) {
      nextErrors.email = 'Email is required.';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      nextErrors.email = 'Enter a valid email address.';
    }

    if (homepage) {
      try {
        const parsedUrl = new URL(homepage);
        const hasValidProtocol = parsedUrl.protocol === 'http:' || parsedUrl.protocol === 'https:';

        if (!hasValidProtocol) {
          nextErrors.homepage = 'Homepage must start with http:// or https://.';
        }
      } catch {
        nextErrors.homepage = 'Enter a valid homepage URL.';
      }
    }

    this.formErrors.set(nextErrors);

    return !Object.values(nextErrors).some(Boolean);
  }

  private clearFormErrors(): void {
    this.formErrors.set({
      userName: '',
      email: '',
      homepage: '',
      rawText: '',
    });
  }

  private applyTagToValue(
    source: string,
    textarea: HTMLTextAreaElement,
    tag: 'i' | 'strong' | 'code' | 'a',
  ): { text: string; start: number; end: number } {
    const selectionStart = textarea.selectionStart ?? 0;
    const selectionEnd = textarea.selectionEnd ?? 0;
    const selectedText = source.slice(selectionStart, selectionEnd);
    const { openTag, closeTag } = this.getTagTokens(tag);
    const content = selectedText;

    const updatedText =
      source.slice(0, selectionStart) +
      openTag +
      content +
      closeTag +
      source.slice(selectionEnd);

    const nextSelectionStart = selectionStart + openTag.length;
    const nextSelectionEnd = nextSelectionStart + content.length;

    return {
      text: updatedText,
      start: nextSelectionStart,
      end: nextSelectionEnd,
    };
  }

  private getTagTokens(tag: 'i' | 'strong' | 'code' | 'a'): { openTag: string; closeTag: string } {
    switch (tag) {
      case 'i':
        return { openTag: '<i>', closeTag: '</i>' };
      case 'strong':
        return { openTag: '<strong>', closeTag: '</strong>' };
      case 'code':
        return { openTag: '<code>', closeTag: '</code>' };
      case 'a':
        return { openTag: '<a href="" title="">', closeTag: '</a>' };
    }
  }

  private restoreTextareaSelection(
    textarea: HTMLTextAreaElement,
    selectionStart: number,
    selectionEnd: number,
  ): void {
    queueMicrotask(() => {
      textarea.focus();
      textarea.setSelectionRange(selectionStart, selectionEnd);
    });
  }

  private forceReloadReplies(nodeId: string): void {
    this.updateNode(nodeId, (node) => ({
      ...node,
      isRepliesOpen: true,
      isRepliesLoading: true,
      replies: [],
    }));

    this.loadReplies(nodeId);
  }

  private loadReplies(nodeId: string): void {
    this.http.get<CommentApiModel[]>(`${this.apiUrl}/${nodeId}/replies`).subscribe({
      next: (response) => {
        this.updateNode(nodeId, (node) => ({
          ...node,
          isRepliesOpen: true,
          isRepliesLoading: false,
          replies: response.map((reply) => this.mapApiNode(reply)),
        }));
      },
      error: () => {
        this.updateNode(nodeId, (node) => ({
          ...node,
          isRepliesOpen: true,
          isRepliesLoading: false,
        }));
      },
    });
  }

  private loadComments(): void {
    this.isLoading.set(true);
    this.errorMessage.set('');

    const [sortBy, sortDirection] = this.selectedSort.split('-');

    this.http
      .get<PagedResponse<CommentApiModel>>(this.apiUrl, {
        params: {
          page: this.currentPage(),
          pageSize: this.pageSize,
          sortBy,
          sortDirection,
        },
      })
      .subscribe({
        next: (response) => {
          this.comments.set(response.items.map((comment) => this.mapApiNode(comment)));
          this.totalCount.set(response.totalCount);
          this.totalPages.set(response.totalPages);
          this.currentPage.set(response.page);
          this.isLoading.set(false);
        },
        error: () => {
          this.errorMessage.set('Could not load comments from backend.');
          this.isLoading.set(false);
        },
      });
  }

  private loadCaptcha(): void {
    this.isCaptchaLoading.set(true);

    this.http.get<CaptchaApiResponse>(this.captchaApiUrl).subscribe({
      next: (response) => {
        this.captchaId.set(response.captchaId);
        this.captchaImageUrl.set(`data:image/svg+xml;base64,${response.imageBase64}`);
        this.isCaptchaLoading.set(false);
      },
      error: () => {
        const fallback = this.createLocalCaptcha();
        this.captchaId.set(fallback.captchaId);
        this.captchaImageUrl.set(fallback.imageUrl);
        this.isCaptchaLoading.set(false);
      },
    });
  }

  private openCaptchaModal(pendingSubmission: PendingSubmission): void {
    this.pendingSubmission.set(pendingSubmission);
    this.captchaModal.set({
      isOpen: true,
      code: '',
      error: '',
      isSubmitting: false,
    });
    this.loadCaptcha();
  }

  private buildPendingSubmissionInput(
    pendingSubmission: PendingSubmission,
    captchaCode: string,
  ): { parentId: string | null; rawText: string; attachment: File | null; captchaCode: string } | null {
    if (pendingSubmission.kind === 'root') {
      return {
        parentId: null,
        rawText: this.draft.rawText.trim(),
        attachment: this.draft.attachment,
        captchaCode,
      };
    }

    if (!pendingSubmission.nodeId) {
      return null;
    }

    const currentNode = this.findNodeById(this.comments(), pendingSubmission.nodeId);

    if (!currentNode) {
      return null;
    }

    return {
      parentId: pendingSubmission.nodeId,
      rawText: currentNode.replyDraft.trim(),
      attachment: currentNode.replyAttachment,
      captchaCode,
    };
  }

  private handleRootSubmitSuccess(): void {
    this.clearFormErrors();
    this.draft.rawText = '';
    this.draft.attachment = null;
    this.draft.attachmentName = '';
    this.draft.attachmentError = '';
    this.submitMessage.set('Comment created successfully.');
    this.isSubmitting.set(false);
    this.currentPage.set(1);
    this.loadComments();
  }

  private handleReplySubmitSuccess(nodeId: string): void {
    this.clearFormErrors();
    this.updateNode(nodeId, (node) => ({
      ...node,
      isReplySubmitting: false,
      isReplyFormOpen: false,
      replyDraft: '',
      replyMessage: '',
      replyAttachment: null,
      replyAttachmentName: '',
      replyAttachmentError: '',
      replies: [],
    }));

    this.forceReloadReplies(nodeId);
  }

  private mapApiNode(comment: CommentApiModel): ThreadNode {
    const plainText = this.extractPlainText(comment.sanitizedHtml);
    const shouldClamp = plainText.length > 420;

    return {
      id: comment.id,
      parentId: comment.parentId,
      userName: comment.userName,
      email: comment.email,
      homepage: comment.homepage ?? 'http://localhost',
      sanitizedHtml: comment.sanitizedHtml,
      isExpanded: false,
      shouldClamp,
      createdAtUtc: new Date(comment.createdAtUtc).toLocaleString(),
      attachmentUrl: comment.attachmentUrl ? `${this.fileBaseUrl}${comment.attachmentUrl}` : null,
      attachmentContentType: comment.attachmentContentType ?? null,
      attachmentOriginalName: comment.attachmentOriginalName ?? null,
      isRepliesOpen: false,
      isRepliesLoading: false,
      isReplyFormOpen: false,
      isReplySubmitting: false,
      replyDraft: '',
      replyMessage: '',
      replyAttachment: null,
      replyAttachmentName: '',
      replyAttachmentError: '',
      replies: [],
    };
  }

  private extractPlainText(value: string): string {
    if (!value) {
      return '';
    }

    return value.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  }

  private findNodeById(nodes: ThreadNode[], nodeId: string): ThreadNode | null {
    for (const node of nodes) {
      if (node.id === nodeId) {
        return node;
      }

      const nested = this.findNodeById(node.replies, nodeId);
      if (nested) {
        return nested;
      }
    }

    return null;
  }

  private updateNode(nodeId: string, updater: (node: ThreadNode) => ThreadNode): void {
    this.comments.update((nodes) => this.updateNodeList(nodes, nodeId, updater));
  }

  private updateNodeList(
    nodes: ThreadNode[],
    nodeId: string,
    updater: (node: ThreadNode) => ThreadNode,
  ): ThreadNode[] {
    return nodes.map((node) => {
      if (node.id === nodeId) {
        return updater(node);
      }

      if (node.replies.length === 0) {
        return node;
      }

      return {
        ...node,
        replies: this.updateNodeList(node.replies, nodeId, updater),
      };
    });
  }

  private createLocalCaptcha(): { captchaId: string; imageUrl: string } {
    const code = Math.random().toString(36).slice(2, 8).toUpperCase();
    const captchaId = crypto.randomUUID();
    const svg = `
      <svg xmlns="http://www.w3.org/2000/svg" width="180" height="64" viewBox="0 0 180 64">
        <rect width="180" height="64" rx="14" fill="#f5e7d2"/>
        <path d="M12 46 C40 20, 70 58, 100 28 S150 14, 168 36" stroke="#d39a57" stroke-width="3" fill="none" opacity="0.55"/>
        <path d="M16 22 C42 42, 76 8, 104 36 S150 54, 166 24" stroke="#8f6030" stroke-width="2" fill="none" opacity="0.35"/>
        <text x="90" y="42" text-anchor="middle" font-size="26" font-family="monospace" letter-spacing="5" fill="#704824">${code}</text>
      </svg>
    `.trim();

    return {
      captchaId,
      imageUrl: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`,
    };
  }

  private loadStoredCredentials(): void {
    const storedValue = localStorage.getItem(this.credentialsStorageKey);

    if (!storedValue) {
      return;
    }

    try {
      const parsedValue = JSON.parse(storedValue) as {
        userName?: string;
        email?: string;
        homepage?: string;
      };

      this.draft.userName = parsedValue.userName ?? '';
      this.draft.email = parsedValue.email ?? '';
      this.draft.homepage = parsedValue.homepage ?? '';
    } catch {
      localStorage.removeItem(this.credentialsStorageKey);
    }
  }
}
