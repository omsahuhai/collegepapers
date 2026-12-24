export function getBreadcrumbSteps({
  university,
  uniRecord,
  collegeRecord,
  courseRecord,
  selectedSemester,
  selectedSubject,
  semesterNumber,
  period,
  basePrefix = '/institutions',
}) {
  const steps = [{ label: 'Home', href: '/' }];
  const isV2 = basePrefix === '/institutions' || basePrefix === '/admin/edit';

  if (uniRecord) {
    steps.push({
      label: (uniRecord.short_name || uniRecord.code).toUpperCase(),
      href:
        basePrefix === '/admin/edit'
          ? `/admin/edit/${uniRecord.code}`
          : uniRecord.institution_type === 'autonomous_college'
            ? `${basePrefix}/${uniRecord.code}`
            : `${basePrefix}/${uniRecord.code}/colleges`,
    });
  }

  if (collegeRecord && collegeRecord.code !== uniRecord?.code) {
    steps.push({
      label: (collegeRecord.short_name || collegeRecord.code).toUpperCase(),
      href:
        basePrefix === '/admin/edit'
          ? `/admin/edit/${collegeRecord.code}`
          : `${basePrefix}/${collegeRecord.code}`,
    });
  }

  const activeInstCode = collegeRecord?.code || uniRecord?.code || university;

  if (courseRecord) {
    const courseUrl = isV2
      ? basePrefix === '/admin/edit'
        ? `/admin/edit/${activeInstCode}/offering/${courseRecord.code}`
        : `${basePrefix}/${activeInstCode}/${courseRecord.code}`
      : `${basePrefix}/${activeInstCode}`;
    steps.push({
      label: (courseRecord.code || courseRecord.name || 'Course').toUpperCase(),
      href: courseUrl,
    });
  }

  if (selectedSemester) {
    const semSeg = period?.routeKey || (semesterNumber != null
        ? String(semesterNumber)
        : String(selectedSemester).replace(/\D+/g, '') || encodeURIComponent(selectedSemester));
    const semUrl =
      isV2 && courseRecord?.code
        ? basePrefix === '/admin/edit'
          ? `/admin/edit/${activeInstCode}/offering/${courseRecord.code}/${semSeg}`
          : `${basePrefix}/${activeInstCode}/${courseRecord.code}/${semSeg}`
        : `${basePrefix}/${activeInstCode}`;
    steps.push({
      label: selectedSemester,
      href: semUrl,
    });
  }

  if (selectedSubject) {
    steps.push({
      label: selectedSubject,
    });
  }

  if (steps.length > 0) {
    delete steps[steps.length - 1].href;
  }

  return steps;
}

export function getBackUrl({
  university,
  uniRecord,
  collegeRecord,
  courseRecord,
  selectedSemester,
  selectedSubject,
  semesterNumber,
  period,
  basePrefix = '/institutions',
}) {
  const activeInstCode = collegeRecord?.code || uniRecord?.code || university;

  if (selectedSubject && courseRecord?.code) {
    const semSeg = period?.routeKey || (semesterNumber != null
        ? String(semesterNumber)
        : String(selectedSemester || '').replace(/\D+/g, '') || '');
    if (semSeg) {
      return basePrefix === '/admin/edit'
        ? `/admin/edit/${activeInstCode}/offering/${courseRecord.code}/${semSeg}`
        : `${basePrefix}/${activeInstCode}/${courseRecord.code}/${semSeg}`;
    }
    return basePrefix === '/admin/edit'
      ? `/admin/edit/${activeInstCode}/offering/${courseRecord.code}`
      : `${basePrefix}/${activeInstCode}/${courseRecord.code}`;
  }

  if (selectedSemester && courseRecord?.code) {
    return basePrefix === '/admin/edit'
      ? `/admin/edit/${activeInstCode}/offering/${courseRecord.code}`
      : `${basePrefix}/${activeInstCode}/${courseRecord.code}`;
  }

  if (courseRecord) {
    return basePrefix === '/admin/edit'
      ? `/admin/edit/${activeInstCode}`
      : `${basePrefix}/${activeInstCode}`;
  }

  if (collegeRecord && uniRecord && collegeRecord.code !== uniRecord.code) {
    return basePrefix === '/admin/edit'
      ? `/admin/edit/${uniRecord.code}`
      : `${basePrefix}/${uniRecord.code}/colleges`;
  }

  if (uniRecord?.institution_type === 'university' && basePrefix !== '/admin/edit') {
    return `${basePrefix}/${uniRecord.code}/colleges`;
  }

  if (basePrefix === '/admin/edit') {
    return '/admin/edit';
  }

  return '/';
}
