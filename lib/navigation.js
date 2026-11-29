export function getBreadcrumbSteps({
  university,
  uniRecord,
  collegeRecord,
  courseRecord,
  selectedSemester,
  selectedSubject,
}) {
  const steps = [
    { label: 'Home', href: '/' },
  ];

  if (uniRecord) {
    steps.push({
      label: uniRecord.code.toUpperCase(),
      href: `/institutions/${uniRecord.code}/colleges`,
    });
  }

  if (collegeRecord && collegeRecord.code !== uniRecord?.code) {
    steps.push({
      label: collegeRecord.code.toUpperCase(),
      href: `/institutions/${collegeRecord.code}`,
    });
  }

  if (courseRecord) {
    const courseUrl = `/institutions/${collegeRecord ? collegeRecord.code : uniRecord?.code || university}`;
    steps.push({
      label: (courseRecord.code || courseRecord.name || 'Course').toUpperCase(),
      href: courseUrl,
    });
  }

  if (selectedSemester) {
    const semUrl = `/institutions/${collegeRecord ? collegeRecord.code : uniRecord?.code || university}`;
    steps.push({
      label: selectedSemester,
      href: semUrl,
    });
  }

  if (selectedSubject) {
    steps.push({
      label: selectedSubject,
      // The last step typically doesn't need an href, or it just acts as current page
    });
  }

  // Remove the href from the very last step to match previous behavior where current step is not a link
  if (steps.length > 0) {
    delete steps[steps.length - 1].href;
  }

  return steps;
}

export function getBackUrl({
  university,
  collegeRecord,
  courseRecord,
  selectedSemester,
  selectedSubject,
}) {
  // If we are at the subject level (showing papers), back goes to offerings page
  if (selectedSubject) {
    return `/institutions/${collegeRecord?.code || university}`;
  }

  // If we are at the semester level, back goes to offerings page
  if (selectedSemester) {
    return `/institutions/${collegeRecord?.code || university}`;
  }
  
  // If we are at the course level, back goes to college (if college exists) or university
  if (courseRecord) {
    if (collegeRecord) {
      return `/institutions/${collegeRecord.code}`;
    }
    return `/institutions/${university}`;
  }
  
  // If we are at the college level, back goes to university colleges list
  if (collegeRecord) {
    return `/institutions/${university}/colleges`;
  }
  
  // If we are at university level, back goes to root
  return '/';
}
