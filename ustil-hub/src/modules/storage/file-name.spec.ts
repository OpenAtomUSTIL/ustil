import {
  buildContentDisposition,
  repairMojibakeFileName,
  sanitizeOriginalFileName,
} from './file-name';

describe('file-name 规范化与防乱码', () => {
  describe('repairMojibakeFileName', () => {
    it('修复 Latin-1 误解码 UTF-8 导致的中文/日文/韩文/emoji 乱码', () => {
      const toLatin1Mojibake = (s: string) => Buffer.from(s, 'utf8').toString('latin1');

      expect(repairMojibakeFileName(toLatin1Mojibake('实验报告.pdf'))).toBe('实验报告.pdf');
      expect(repairMojibakeFileName(toLatin1Mojibake('我的 作业 (1).docx'))).toBe('我的 作业 (1).docx');
      expect(repairMojibakeFileName(toLatin1Mojibake('日本語テスト.pdf'))).toBe('日本語テスト.pdf');
      expect(repairMojibakeFileName(toLatin1Mojibake('한글.zip'))).toBe('한글.zip');
      expect(repairMojibakeFileName(toLatin1Mojibake('期末作业🚀.pdf'))).toBe('期末作业🚀.pdf');
    });

    it('修复双重编码乱码', () => {
      const once = Buffer.from('作业.pdf', 'utf8').toString('latin1');
      const twice = Buffer.from(once, 'utf8').toString('latin1');
      expect(repairMojibakeFileName(twice)).toBe('作业.pdf');
    });

    it('不误伤正常 UTF-8 中文、ASCII 及合法 Latin-1 文件名', () => {
      expect(repairMojibakeFileName('实验报告.pdf')).toBe('实验报告.pdf');
      expect(repairMojibakeFileName('work-01.pdf')).toBe('work-01.pdf');
      expect(repairMojibakeFileName('résumé.pdf')).toBe('résumé.pdf');
      expect(repairMojibakeFileName('café.pdf')).toBe('café.pdf');
    });
  });

  describe('sanitizeOriginalFileName', () => {
    it('剥离路径段、控制字符与首尾点号，并去除多余空白', () => {
      expect(sanitizeOriginalFileName('../../etc/passwd.pdf')).toBe('passwd.pdf');
      expect(sanitizeOriginalFileName('C:\\Users\\demo\\实验报告.pdf')).toBe('实验报告.pdf');
      expect(sanitizeOriginalFileName('  实验报告.pdf  ')).toBe('实验报告.pdf');
      expect(sanitizeOriginalFileName('evil\r\nX-Inject: 1.pdf')).toBe('evilX-Inject: 1.pdf');
      expect(sanitizeOriginalFileName('..', 'pdf')).toBe('file.pdf');
      expect(sanitizeOriginalFileName('   ', 'docx')).toBe('file.docx');
    });

    it('超长文件名按码点截断并保留扩展名（不拆散 emoji）', () => {
      const longName = '报告'.repeat(120) + '🚀.pdf';
      const sanitized = sanitizeOriginalFileName(longName, 'pdf');
      expect(Array.from(sanitized).length).toBeLessThanOrEqual(200);
      expect(sanitized.endsWith('.pdf')).toBe(true);
      expect(sanitized).not.toContain('�');
    });
  });

  describe('buildContentDisposition', () => {
    it('中文文件名输出合法 ASCII 回退与 RFC 5987 UTF-8 filename*', () => {
      expect(buildContentDisposition('attachment', '实验报告.pdf')).toBe(
        "attachment; filename=\"file.pdf\"; filename*=UTF-8''%E5%AE%9E%E9%AA%8C%E6%8A%A5%E5%91%8A.pdf",
      );
      expect(buildContentDisposition('inline', 'work-01.pdf')).toBe(
        "inline; filename=\"work-01.pdf\"; filename*=UTF-8''work-01.pdf",
      );
      expect(buildContentDisposition('attachment', Buffer.from('作业(1).pdf', 'utf8').toString('latin1'))).toBe(
        `attachment; filename="(1).pdf"; filename*=UTF-8''%E4%BD%9C%E4%B8%9A%281%29.pdf`,
      );
    });
  });
});
