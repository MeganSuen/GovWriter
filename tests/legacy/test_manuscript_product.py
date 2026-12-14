"""Exercise the isolated archived manuscript components against the public example."""

from io import BytesIO
import json
from pathlib import Path
from zipfile import ZipFile

from docx import Document
from docx.oxml.ns import qn
from docx.shared import Cm, Pt
import pytest

from govwriter_legacy.runtime.host_docx import render_host_docx
from govwriter_legacy.runtime.host_facts import agenda_facts, _person_addresses
from govwriter_legacy.runtime.host_revision import (
    RevisionFactClarification, apply_revision_fact_state, resolve_revision_fact_state,
)
from govwriter_legacy.runtime.host_revision_effectiveness import build_revision_effectiveness_contract
from govwriter_legacy.runtime.host_revision_patch import (
    apply_targeted_revision, build_targeted_revision_plan, outside_bytes_preserved,
)

FIXTURES = Path(__file__).resolve().parents[2] / 'ui-preview/public/demo'


@pytest.mark.parametrize('slug', ('host-v1', 'host-v2', 'speech', 'news'))
def test_exported_words_and_layout(slug):
    text = (FIXTURES / (slug + '.txt')).read_text()
    expected_lines = [line for line in text.splitlines() if line]
    for data in (render_host_docx(text), (FIXTURES / (slug + '.docx')).read_bytes()):
        document = Document(BytesIO(data))
        section = document.sections[0]
        assert [p.text for p in document.paragraphs] == expected_lines
        assert abs(section.top_margin - Cm(3.6)) < Pt(.1)
        assert abs(section.left_margin - Cm(2.6)) < Pt(.1)
        assert document.paragraphs[0].runs[0].font.size == Pt(22)
        paragraph = document.paragraphs[2]
        assert paragraph.paragraph_format.line_spacing == Pt(28)
        assert paragraph.paragraph_format.first_line_indent == Pt(32)
        assert paragraph.runs[0]._element.rPr.rFonts.get(qn('w:eastAsia')) == '仿宋'
        with ZipFile(BytesIO(data)) as archive:
            assert b' PAGE ' in archive.read('word/footer1.xml')
            assert b'<w:highlight' not in archive.read('word/document.xml')


def test_agenda_keeps_attendance_separate_and_projects_three_addresses():
    agenda = (FIXTURES / 'agenda.txt').read_text()
    facts = agenda_facts(agenda.splitlines())
    assert facts['agenda_segments']
    assert any('沈知遥' in segment['speakers'] for segment in facts['agenda_segments'])
    addresses = _person_addresses({
        'name':'沈知遥', 'institution':'栖澜市产业技术研究院',
        'full_official_title':'副院长', 'formal_honorific':'女士',
        'preferred_short_address':'沈院长',
    })
    assert addresses['opening_formal_address']=='栖澜市产业技术研究院副院长沈知遥女士'
    assert addresses['short_spoken_address']=='沈院长'
    assert '女士' not in addresses['long_spoken_address']


def test_revision_keeps_source_and_inherited_facts_without_mutating_activity():
    title='栖澜科创园专题交流修订场'
    form={'title':'原活动', 'agenda_raw':(FIXTURES/'agenda.txt').read_text()}
    prep={'role':'', 'customRole':'科技金融部副总经理', 'customName':'顾宁远'}
    change={'field':'title','operation':'set','subject':'','value':title,'source':'user_message'}
    kwargs={'changes':[change],'preparation_changes':[],'message_id':'source-message','activity_form':form,
        'attachments':[],'base_prep':prep,'inherited_state':None,'person_registry':None}
    with pytest.raises(RevisionFactClarification, match='revision_fact_not_in_message'):
        resolve_revision_fact_state(message='换一个标题', **kwargs)
    state=resolve_revision_fact_state(message=title, **kwargs)
    assert state['accepted_changes'][0]['source_id']=='source-message'
    next_state=resolve_revision_fact_state(message='只调整收尾', **{
        **kwargs,'changes':[],'inherited_state':state,'message_id':'follow-up',
    })
    revised, resolved=apply_revision_fact_state(activity_form=form,state=next_state)
    assert (revised['title'],resolved,form['title'])==(title,prep,'原活动')
    assert next_state['accepted_changes']==state['accepted_changes']


def test_bounded_revision_preserves_other_paragraphs():
    base='主持稿\n\n各位来宾，大家好！欢迎参加交流。\n\n下面有请沈院长发言。\n\n今天的交流到此结束，谢谢。'
    contract=build_revision_effectiveness_contract('结尾再长一些')
    plan=build_targeted_revision_plan(base=base, contract=contract, has_structured_changes=False)
    assert plan is not None
    replacement='欢迎各位会后继续交流，感谢大家参加。今天的交流到此结束。'
    raw=json.dumps({'patch':{'repair_id':plan['repair_id'],'original_sha256':plan['original_sha256'],'replacement':replacement}})
    result=apply_targeted_revision(base=base,plan=plan,raw=raw,max_body_chars=1500)
    assert outside_bytes_preserved(base=base,candidate=result['candidate'],plan=plan)
    with pytest.raises(ValueError, match='base_changed'):
        apply_targeted_revision(base=base[:-3]+'再见。',plan=plan,raw=raw,max_body_chars=1500)
