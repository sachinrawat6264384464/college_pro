import {
  buildPasswordResetEmail,
  buildStudentOnboardingCredentialsEmail,
  buildWorkflowNotificationEmail,
  escapeHtml,
} from './mail-templates';

describe('mail-templates', () => {
  it('escapes HTML special characters safely', () => {
    expect(escapeHtml('<script>alert("xss")</script> & \'test\'')).toBe(
      '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; &#39;test&#39;',
    );
  });

  it('builds password reset email with URL-encoded token and escaped recipient name', () => {
    const result = buildPasswordResetEmail(
      {
        to: 'student@college.edu',
        recipientName: 'Aarav <Admin>',
        resetToken: 'tok+1/2=3',
        expiresInMinutes: 30,
      },
      'https://portal.college.edu/',
    );

    expect(result.subject).toContain('Reset');
    expect(result.text).toContain('https://portal.college.edu/reset-password?token=tok%2B1%2F2%3D3');
    expect(result.html).toContain('Aarav &lt;Admin&gt;');
    expect(result.html).toContain('30 minutes');
  });

  it('builds workflow notification email with status badge and optional action link', () => {
    const result = buildWorkflowNotificationEmail(
      {
        to: 'student@college.edu',
        recipientName: 'Priya',
        title: 'Achievement Approved',
        message: 'Your Hackathon Certificate was verified <ok>.',
        statusLabel: 'APPROVED',
        actionPath: '/student/submissions/123',
      },
      'http://localhost:3000',
    );

    expect(result.subject).toBe('[CMS] Achievement Approved (APPROVED)');
    expect(result.text).toContain('http://localhost:3000/student/submissions/123');
    expect(result.html).toContain('Your Hackathon Certificate was verified &lt;ok&gt;.');
    expect(result.html).toContain('APPROVED');
  });

  it('builds student onboarding credentials email with username, escaped password, and instructions', () => {
    const result = buildStudentOnboardingCredentialsEmail(
      {
        to: 'aarav@college.edu',
        studentName: 'Aarav <IT1>',
        institutionName: 'CampusCore Institute',
        enrollmentNumber: '2026IT1001',
        temporaryPassword: 'Cms@74kM<2>R',
        departmentName: 'Information Technology',
        branchName: 'IT1',
        academicYearLabel: '2nd Year',
        sectionName: 'A',
        semesterLabel: 'Sem 3 (Semester 3)',
      },
      'https://portal.college.edu/',
    );

    expect(result.subject).toContain('2026IT1001');
    expect(result.text).toContain('Username (Enrollment Number): 2026IT1001');
    expect(result.text).toContain('Temporary Password: Cms@74kM<2>R');
    expect(result.text).toContain('Step-by-Step Instructions:');
    expect(result.html).toContain('Aarav &lt;IT1&gt;');
    expect(result.html).toContain('Cms@74kM&lt;2&gt;R');
    expect(result.html).toContain('https://portal.college.edu/login');
  });
});
